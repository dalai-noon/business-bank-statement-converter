import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { parseStatement, parseStatements, registerParser, pickParser, prepareFixtureText,
  assertStatementReadyForImport, toRows, toCSV } from 'business-bank-statement-parser';
import { parseStatements as parseDbs } from 'business-bank-statement-parser/dbs';
import { parseStatements as parseAnext } from 'business-bank-statement-parser/anext';
import { pageText } from 'business-bank-statement-parser/pdfjs';

const dbs = `DBS Bank Account Statement
Account No: 0000000000
01-Jan-2030 to 31-Jan-2030`;
const active = `Balance Brought Forward 12.00
02-Jan-30 02-Jan-30 FAST PAYMENT 4.00 16.00
Balance Carried Forward 16.00`;
const multi = [dbs, 'Currency: USD', active, 'Currency: SGD', active,
  'Currency: EUR', 'Balance Brought Forward 9.00', 'Balance Carried Forward 9.00',
  'Currency: JPY', 'Balance Brought Forward 0.00', 'Balance Carried Forward 0.00'].join('\n');

test('DBS isolates currencies and keeps dormant balances', () => {
  const all = parseStatements(multi);
  assert.deepEqual(parseDbs(multi), all);
  assert.deepEqual(all.map(s => s.currency), ['USD','SGD','EUR']);
  assert.equal(all[2].closingBalance, 9);
  assert.equal(all[2].transactions.length, 0);
  assert.equal(parseStatements(multi, {includeZeroBalances:true}).length, 4);
  assert.deepEqual(parseStatement(multi), all[1]);
  assert.equal(parseStatement(dbs + '\n' + active).currency, 'SGD');
  assert.notEqual(all[0].transactions[0].txId, all[1].transactions[0].txId);
  const changed = parseStatements(multi.replace('Forward 16.00', 'Forward 16.01'));
  assert.deepEqual(changed.slice(0,2).map(s => s.balanceCheck.passed), [false,true]);
  all[0].transactions[0].incoming++;
  assert.throws(() => assertStatementReadyForImport(all[0]), /validation/);
});

const anext = `ANEXT Bank Account Statement
Account No: 000000000
CNH
Account Summary
Opening Balance 5.00
Total Debit 0.00
Total Credit 2.00
of which Interest Earned 0.00
Closing Balance 7.00
02 Jan 2030 PAYNOW From SAMPLE - 1.00
02 Jan 2030 PAYNOW From SAMPLE - 1.00
GBP
Opening Balance 8.00
Closing Balance 8.00
AUD
Opening Balance 0.00
Closing Balance 0.00`;

test('ANEXT non-SGD primary and repeated identical same-day movements', () => {
  const statements = parseStatements(anext);
  assert.deepEqual(parseAnext(anext), statements);
  assert.deepEqual(statements.map(s => s.currency), ['CNH','GBP']);
  const first = parseStatement(anext);
  assert.equal(first.balanceCheck.passed, true);
  assert.deepEqual(first, statements[0]);
  assert.notEqual(first.transactions[0].txId, first.transactions[1].txId);
  assert.equal(parseStatements(anext,{includeZeroBalances:true}).length, 3);
});

test('registry rejects unknown and ambiguous layouts', () => {
  for (const text of ['2030-01-02 OTHER 1.00', dbs, 'ANEXT Account Statement', 'OCBC Bank Statement of Account']) {
    assert.throws(() => parseStatement(text), /Unsupported statement layout/);
    assert.throws(() => parseStatements(text), /Unsupported statement layout/);
  }
  registerParser({detect: text => text.includes('COLLISION'), parse: () => ({transactions:[]})});
  assert.throws(() => pickParser(dbs + '\n' + active + ' COLLISION'), /Multiple/);
});

test('exports preserve order, dates, nulls, quotes and embedded line breaks', () => {
  const data = parseStatements(multi);
  assert.deepEqual(toRows(data, {columns:['date','currency','outgoing','incoming'], currencies:['USD']}),
    [['date','currency','outgoing','incoming'],['2030-01-02','USD','',4]]);
  const fields = ['bank', 'accountNumber', 'date', 'currency', 'description', 'outgoing', 'incoming', 'balance'];
  assert.deepEqual(toRows(data)[0], fields);
  assert.equal(toCSV(data).split('\r\n')[0], fields.join(','));
  assert.equal(toRows(data, {columns:['txId']})[1][0], data[0].transactions[0].txId);
  data[0].transactions[0].description = 'a,"b"\nc';
  assert.equal(toCSV(data,{columns:['currency','description']}), 'currency,description\r\nUSD,"a,""b""\nc"\r\nSGD,FAST PAYMENT');
  assert.equal(toCSV(data[1],{columns:['incoming'],includeHeaders:false}), '4');
  data[1].transactions[0].description = '=1+1';
  assert.equal(toCSV(data[1],{columns:['description'],includeHeaders:false,escapeFormulas:true}), "'=1+1");
});

test('fixed-width sanitizer preserves money, dates and parsing, bypass is exact', () => {
  const raw = multi.replace('Account No:', 'Account Holder: SYNTHETIC\r\n42 DEMO LANE\r\nAccount No:')
    .replace('0000000000','1234567890').replace('FAST PAYMENT','FAST PAYMENT EXAMPLE 202012345Z ABC123456789')
    + '\nPRIVATE CUSTOM';
  const options = {bankRules:[/PRIVATE/i],extraRedactions:['CUSTOM']};
  const clean = prepareFixtureText(raw, options);
  assert.equal(prepareFixtureText(raw,{...options,sanitize:false}), raw);
  assert.equal(clean.replace(/\S/g,'_'), raw.replace(/\S/g,'_'));
  assert.doesNotMatch(clean,/SYNTHETIC|DEMO|1234567890|EXAMPLE|202012345Z|ABC123|PRIVATE|CUSTOM/);
  assert.ok(clean.includes('01-Jan-2030'));
  assert.equal(prepareFixtureText('10000000000.00'), '10000000000.00');
  assert.equal(parseStatement(clean).balanceCheck.passed,true);
  assert.equal(parseStatement(prepareFixtureText(anext)).balanceCheck.passed,true);
  for (const kind of ['FAST','GIRO','PAYNOW','TRANSFER']) {
    assert.doesNotMatch(prepareFixtureText(kind + ' TO SAMPLE - 1.00'), /SAMPLE/);
  }
});

test('PDF fragments sort by baseline and join adjacent glyphs', () => {
  const item = (str,x,y) => ({str,transform:[1,0,0,1,x,y],width:10,height:10});
  assert.equal(pageText([item('OCBC',0,30),item(' ',10,30),item('Bank',11,30)]), 'OCBC Bank');
  assert.equal(pageText([item('Account',0,30),item(' Details',10,30)]), 'Account Details');
  assert.equal(pageText([item('1.00',80,10),item('SG',0,30),item('D',10,31),item('Fee',1,11)]),
    'SGD\nFee 1.00');
});

test('both standalone bundles agree with ESM and Drive cleanup survives failure', () => {
  const read = file => readFileSync(new URL('../' + file, import.meta.url),'utf8');
  assert.equal(read('docs/browser-bundle.js'), read('dist/browser-bundle.js'));
  for (const file of ['dist/browser-bundle.js','dist/BankStatementParser.gs']) {
    const context = {};
    vm.runInNewContext(read(file),context);
    const api = context.BankStatementParser;
    assert.equal(api.toCSV(api.parseStatements(multi)),toCSV(parseStatements(multi)));
    if (file.endsWith('.gs')) {
      let trashed = false;
      context.Drive = {Files:{create:()=>({id:'temp'})}};
      context.DocumentApp = {openById(){throw Error('OCR failed')}};
      context.DriveApp = {getFileById:()=>({setTrashed:v=>{trashed=v}})};
      assert.throws(()=>api.extractPdfText({getName:()=>'',getBlob:()=>({getContentType:()=>''})}),/OCR failed/);
      assert.equal(trashed,true);
    }
  }
});

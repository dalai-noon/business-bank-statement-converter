import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import * as core from '../src/core/index.js';
import { pageText } from '../src/extractors/pdfjs.js';
import { downloadWorkbook } from '../src/exporters/download.js';

const engines = [core];
for (const file of ['docs/browser-bundle.js', 'dist/BankStatementParser.gs']) {
  const context = {};
  vm.runInNewContext(readFileSync(file, 'utf8'), context);
  engines.push(context.BankStatementParser);
}

const header = '01-Jan-2030 to 31-Jan-2030 Account No: 0000000000';
const dbs = ['DBS Bank Account Statement', header, 'Currency: SGD',
  'Withdrawal Deposit Balance', 'Balance Brought Forward 5.00',
  '02-Jan-30 02-Jan-30 SAMPLE 8.00 -3.00', 'Continue on the next page',
  header, 'Withdrawal Deposit Balance', 'Balance Brought Forward -3.00',
  '03-Jan-30 03-Jan-30 SAMPLE 2.00 -1.00', 'Total 8.00 2.00',
  'Balance Carried Forward -1.00'].join('\n');

test('DBS repeated pages preserve signed balances and reject conflicting carry, period or account', () => {
  for (const api of engines) {
    const s = api.parseStatement(dbs);
    api.assertStatementReadyForImport(s);
    assert.equal(s.openingBalance, 5);
    assert.equal(s.closingBalance, -1);
    assert.equal(s.transactions.length, 2);
    assert.equal(s.transactions[0].outgoing, 8);
    assert.equal(s.transactions[1].incoming, 2);
    assert.throws(() => api.parseStatement(dbs.replace('Forward -3.00','Forward 3.00')), /page opening/);
    for (const change of [header.replace('31-Jan','30-Jan'), header.replace('0000000000','0000000001')]) {
      assert.throws(() => api.parseStatement(dbs.replace(header, change)), /identity/);
    }
  }
});

const cell = (str, right, y) => ({str, transform:[1,0,0,1,right-20,y], width:20, height:10});
const amounts = (right, amount) => [cell('Total',30,10),cell(amount,right,10)];
test('DBS one-sided totals need a proven column and independent row agreement', () => {
  for (const extract of [pageText, engines[1].pageText]) {
    const table = right => extract([cell('Withdrawal',100,40),cell('Deposit',200,40),
      cell('Balance',300,40), ...amounts(right,'4.00')]);
    assert.match(table(100), /Total 4.00 0.00/);
    const parse = right => core.parseStatement('DBS Bank Account Statement\nCurrency: SGD\n' +
      table(right).replace('\nTotal','\nBalance Brought Forward -2.00\n02-Jan-30 02-Jan-30 SAMPLE 4.00 2.00\nTotal'));
    assert.equal(parse(200).balanceCheck.passed,true);
    for (const x of [100,170,300]) assert.equal(parse(x).balanceCheck.passed,false);
  }
});

const uob = 'UOB Statement of Account\nPeriod 01 Jan 2030 to 31 Jan 2030\nAccount Transaction Details\n' +
  'UOB DEMO 000-000-000-0\n';
const idle = (right, amount) => uob + pageText([
  cell('Date Description Withdrawals Deposits Balance',40,60),
  ...[100,200,300].map(x => cell('SGD',x,45)), ...amounts(right,amount)
]).replace('\nTotal','\n01 Jan Balance B/F ' + amount + '\nTotal');

test('UOB inactive periods require verified balances, account, dates and both zero totals', () => {
  for (const api of engines) {
    for (const amount of ['0.00','6.00']) {
      const [s] = api.parseStatements(idle(300,amount));
      api.assertStatementReadyForImport(s);
      assert.equal(s.noActivity,true);
      assert.equal(s.transactions.length,0);
      const book = downloadWorkbook([s], {utils:{book_new:()=>({}),aoa_to_sheet:rows=>({rows}),
        book_append_sheet:(b,s,n)=>{b[n]=s.rows;}}});
      assert.equal(book.Summary[1][7],'Passed (inactive)');
    }
    const source = idle(300,'6.00');
    for (const bad of [idle(200,'6.00'),source.replace('B/F 6','B/F 5'),
      source.replace('000-000-000-0','missing'),source.replace('Period','Missing'),
      source.replace('Total 0.00 0.00','Total 1.00 1.00'), source.replace('Total','02 Jan BROKEN\nTotal')]) {
      assert.equal(api.parseStatement(bad).balanceCheck.passed,false);
    }
  }
});

test('All parser versions agree across the library, browser and Apps Script', () => {
  for (const engine of engines) {
    for (const name of ['ParserAnext','ParserDbs','ParserOcbc','ParserUob']) {
      assert.match(engine[name].VERSION, /^\d+\.\d+\.\d+$/);
      assert.equal(engine[name].VERSION, core[name].VERSION);
    }
    assert.equal(engine.parseStatement(dbs).parserVersion, engine.ParserDbs.VERSION);
  }
});

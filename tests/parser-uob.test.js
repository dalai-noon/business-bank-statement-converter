import test from 'node:test';
import { pageText } from 'business-bank-statement-parser/pdfjs';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { pickParser, ParserUob, parseStatements, assertStatementReadyForImport, toRows, toCSV }
  from 'business-bank-statement-parser';
import uob, { parseStatement as parseUob } from 'business-bank-statement-parser/uob';

// Fictional data. Only the layout conventions come from the PDF.
const sample = `United Overseas Bank Limited
Statement of Account
Period 15 Dec 2030 to 14 Jan 2031
Total SGD 999.00
Account Transaction Details
UOB DEMO 000-000-000-0
Date Description Withdrawals Deposits Balance
SGD SGD SGD
15 Dec Balance B/F 1,000.00
20 Dec SAMPLE CREDIT 45.50 1,045.50
DEMO REFERENCE
01 Jan SAMPLE DEBIT 12.25 1,033.25
Total 12.25 45.50 1,033.25
End of Transaction
02 Jan FOOTER 1.00 1,034.25`;

test('UOB SGD routes through the registry and reconciles calendar days, amounts and totals', () => {
  const [s] = parseStatements(sample);
  assert.equal(s.bank, 'UOB');
  assert.equal(s.accountNumber, '0000000000');
  assertStatementReadyForImport(s, 1000);
  assert.deepEqual(toRows(s, { columns: ['date', 'currency', 'description', 'incoming', 'outgoing'],
    includeHeaders: false }), [
    ['2030-12-20', 'SGD', 'SAMPLE CREDIT DEMO REFERENCE', 45.5, ''],
    ['2031-01-01', 'SGD', 'SAMPLE DEBIT', '', 12.25]
  ]);
  assert.equal(new Set(s.transactions.map(t => t.txId)).size, 2);
});

test('UOB blocks damaged rows, missing summaries, invalid periods and offsetting omissions', () => {
  for (const [before, after] of [
    ['45.50 1,045.50', '45.51 1,045.50'],
    ['01 Jan', '31 Jan'],
    ['01 Jan', '32 Jan'],
    ['Total 12.25 45.50', 'Total 13.25 46.50'],
    ['Total 12.25', 'Unreadable'],
    ['1,033.25\nEnd', '1,033.24\nEnd'],
    ['DEMO REFERENCE', '21 Dec BROKEN ROW'],
    ['000-000-000-0', 'MISSING']
  ]) {
    const [s] = parseStatements(sample.replace(before, after));
    assert.throws(() => assertStatementReadyForImport(s), /validation failed/i);
  }
  assert.throws(() => parseStatements(sample.replace('SGD SGD SGD', 'USD USD USD')), /currency/);
});

test('UOB is built into ESM, browser and Apps Script with identical CSV output', () => {
  assert.equal(ParserUob, uob);
  assert.equal(pickParser(sample), uob);
  const [statement] = parseStatements(sample);
  assert.deepEqual(parseUob(sample), statement);
  const csv = toCSV(statement);
  for (const filename of ['dist/BankStatementParser.gs', 'dist/browser-bundle.js', 'docs/browser-bundle.js']) {
    const context = {};
    vm.runInNewContext(readFileSync(new URL('../' + filename, import.meta.url), 'utf8'), context);
    const api = context.BankStatementParser;
    assert.equal(api.pickParser(sample), api.ParserUob);
    const result = api.parseStatement(sample);
    assert.equal(result.bank, 'UOB');
    assert.equal(result.balanceCheck.passed, true);
    assert.equal(api.toCSV(result), csv);
  }
});

test('UOB recognizes compact PDF headings and spaced currency letters', () => {
  const compact = sample.replace('Statement of Account', 'StatementofAccount')
    .replace('Account Transaction Details', 'AccountTransactionDetails')
    .replace('Date Description Withdrawals Deposits Balance', 'DateDescriptionWithdrawalsDepositsBalance')
    .replace('SGD SGD SGD', 'S G D S G D S G D');
  assert.deepEqual(parseStatements(compact), parseStatements(sample));
  assert.throws(() => parseStatements(compact.replace('S G D S G D S G D', 'SGD USD SGD')), /currency/);
});

test('UOB accepts a blank gross total only with proof of column position', () => {
  const cell = (str, right, y) => ({ str, transform:[1,0,0,1,right-20,y], width:20, height:10 });
  const table = (movement, closing) => pageText([
    cell('Date Description Withdrawals Deposits Balance', 30, 60),
    ...[100, 200, 300].map(x => cell('SGD', x, 45)),
    cell('Total', 30, 30), cell('2.00', movement, 30), cell('7.00', closing, 30)
  ]);
  const text = sample.slice(0, sample.indexOf('Date Description'));
  const input = (movement, closing) => text + table(movement, closing).replace('\nTotal',
    '\n15 Dec Balance B/F 5.00\n16 Dec DEMO CREDIT 2.00 7.00\nTotal');
  const [ok] = parseStatements(input(200, 300));
  assertStatementReadyForImport(ok);
  assert.deepEqual(ok.statementTotals, {debit:0, credit:2});
  for (const [x,y] of [[100,300],[100,200],[180,300],[200,290]]) {
    assert.equal(parseStatements(input(x,y))[0].balanceCheck.passed, false);
  }
  assert.equal(parseStatements(input(200,300).replace('Total 0.00', 'Total'))[0].balanceCheck.passed, false);
});

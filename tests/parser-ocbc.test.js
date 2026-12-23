import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { assertStatementReadyForImport, pickParser, ParserOcbc, parseStatements, toRows, toCSV }
  from 'business-bank-statement-parser';
import ocbc, { parseStatement } from 'business-bank-statement-parser/ocbc';

// Fictional two-page fixture. No statement values or real references.
const header = `OCBC Bank
Statement of Account
Business Growth Account 01 Feb 2032 to 29 Feb 2032
Account No. 000000000000
Transaction Value
Date Date Description Cheque Withdrawal Deposit Balance`;
const sample = `${header}
Balance B/F 1,000.00
01 Feb 02 Feb SAMPLE CREDIT 75.20 1,075.20
DEMO REFERENCE
Please see next page
Deposit Insurance
02 Feb 02 Feb FOOTER 10.00 1,085.20
${header}
29 Feb 01 Mar SAMPLE DEBIT 15.10 1,060.10
Balance C/F 1,060.10
Total Withdrawals/Deposits 15.10 75.20
Total Interest 0.00
01 Feb 01 Feb FOOTER 10.00 1,070.10`;

test('OCBC preserves account, posting dates, wrapped references and both printed totals', () => {
  assert.equal(ocbc.detect(sample), true);
  assert.equal(ocbc.detect('OCBC Bank payment'), false);
  const s = parseStatement(sample);
  assert.equal(s.accountNumber, '000000000000');
  assert.deepEqual(s.statementPeriod, { start: new Date(2032, 1, 1), end: new Date(2032, 1, 29) });
  assert.deepEqual(s.statementTotals, { debit: 15.1, credit: 75.2 });
  assertStatementReadyForImport(s, 1000);
  assert.throws(() => assertStatementReadyForImport(s, 999), /continuity failed/);
  assert.deepEqual(toRows(s, { columns: ['date', 'currency', 'description', 'outgoing', 'incoming'],
    includeHeaders: false }), [
    ['2032-02-01', 'SGD', 'SAMPLE CREDIT DEMO REFERENCE', '', 75.2],
    ['2032-02-29', 'SGD', 'SAMPLE DEBIT', 15.1, '']
  ]);
  assert.equal(new Set(s.transactions.map(t => t.txId)).size, 2);
});

test('OCBC rejects inconsistent page identity, incomplete tables and invalid posting dates', () => {
  for (const [from, to, reason] of [
    ['000000000000', '000000000001', /accounts/],
    ['29 Feb 2032', '28 Feb 2032', /periods/],
    ['Account No.', 'Missing', /header/],
    ['29 Feb 01 Mar', '01 Mar 01 Mar', /outside/],
    ['29 Feb 01 Mar', '30 Feb 01 Mar', /date/],
    ['15.10 1,060.10', 'damaged', /Unreadable/],
    ['Total Withdrawals/Deposits', 'Missing', /totals/]
  ]) assert.throws(() => parseStatement(sample.replace(from, to)), reason);
});

test('OCBC verifies gross totals, row movement and independent closing balance', () => {
  for (const [from, to] of [
    ['15.10 75.20', '16.10 76.20'],
    ['75.20 1,075.20', '75.21 1,075.20'],
    ['C/F 1,060.10', 'C/F 1,060.11']
  ]) {
    const s = parseStatement(sample.replace(from, to));
    assert.throws(() => assertStatementReadyForImport(s), /validation failed/);
  }
});

test('OCBC auto-detection and exports agree across ESM and both bundles', () => {
  assert.equal(pickParser(sample), ParserOcbc);
  const statement = parseStatement(sample);
  assert.deepEqual(parseStatements(sample), [statement]);
  for (const file of ['dist/browser-bundle.js', 'dist/BankStatementParser.gs']) {
    const context = {};
    vm.runInNewContext(readFileSync(new URL('../' + file, import.meta.url), 'utf8'), context);
    const api = context.BankStatementParser;
    assert.equal(api.pickParser(sample), api.ParserOcbc);
    assert.equal(api.toCSV(api.parseStatements(sample)), toCSV(statement));
    assert.throws(() => api.parseStatement('Unknown bank'), /Unsupported/);
  }
});

test('OCBC recognizes irregular bank, title and table spacing across pages', () => {
  const compact = sample.replaceAll('OCBC Bank', 'O C B C Bank')
    .replaceAll('Statement of Account', 'Statement\nof Account')
    .replaceAll('Business Growth Account', 'BusinessGrowthAccount')
    .replaceAll('Date Date Description Cheque Withdrawal Deposit Balance', 'DateDateDescriptionChequeWithdrawalDepositBalance');
  assert.deepEqual(parseStatements(compact), parseStatements(sample));
});

test('OCBC can identify a complete Business Growth table without a text logo', () => {
  const unbranded = sample.replaceAll('OCBC Bank\nStatement of Account\n', '');
  assert.deepEqual(parseStatements(unbranded), parseStatements(sample));
  const wrapped = unbranded.replaceAll('Business Growth Account ', 'Business Growth Account\n')
    .replaceAll('Cheque Withdrawal', 'Cheque\nWithdrawal');
  assert.deepEqual(parseStatements(wrapped), parseStatements(sample));
  for (const missing of ['Business Growth Account', 'Balance B/F', 'Total Withdrawals/Deposits']) {
    assert.throws(() => parseStatements(unbranded.replaceAll(missing, '')), /Unsupported/);
  }
});

test('OCBC delayed totals require a fresh matching header and verified amounts', () => {
  const delayed = block => sample.replace('Total Withdrawals', 'Please see next page\nDeposit Insurance\n' +
    block + '\nTotal Withdrawals');
  assert.deepEqual(parseStatement(delayed(header)), parseStatement(sample));
  for (const block of ['', header.replace('000000000000','000000000001'),
    header.replace('29 Feb','28 Feb'), header.replace('Account No.', 'Missing'),
    '28 Feb 28 Feb SAMPLE 1.00 1,061.10\n' + header]) {
    assert.throws(() => parseStatement(delayed(block)));
  }
  assert.equal(parseStatement(delayed(header).replace('15.10 75.20','16.10 76.20')).balanceCheck.passed, false);
});

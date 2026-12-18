import test from 'node:test';
import assert from 'node:assert/strict';
import { formatMoney, accountSuffix, downloadName, downloadCSV, previewData } from '../src/exporters/download.js';
import { parseStatements } from 'business-bank-statement-parser';

function section(code, count) {
  const lines = ['Currency: ' + code, 'Balance Brought Forward 100.00'];
  for (let i = 1; i <= count; i++) {
    lines.push('02-Jan-30 02-Jan-30 SAMPLE ' + i + ' 1.00 ' + (100 + i) + '.00');
  }
  return [...lines, 'Balance Carried Forward ' + (100 + count) + '.00'].join('\n');
}

const sample = ['DBS Bank Account Statement', 'Account No: 0000000007',
  '01-Jan-2030 to 31-Jan-2030', section('SGD', 4), section('USD', 12)].join('\n');

test('preview counts the full selection and CSV includes all transactions in source order', () => {
  const data = parseStatements(sample);
  const { rows, count } = previewData(data);
  assert.equal(count, 16);
  assert.equal(rows.length, 10);
  assert.equal(rows[3][1], 'SGD');
  assert.equal(rows[4][1], 'USD');
  assert.equal(downloadName(data), '2030-01_DBS_0007_MULTI');
  assert.equal(accountSuffix({accountNumber:null}), 'XXXX');
  const usd = data.filter(s => s.currency === 'USD');
  assert.equal(downloadName(usd), '2030-01_DBS_0007_USD');
  assert.equal(previewData(usd).count, 12);
  assert.equal(previewData(usd).rows.length, 10);
  assert.equal(downloadCSV(data).split('\r\n').length, 17);
  const csv = downloadCSV(usd).split('\r\n');
  assert.equal(csv.length, 13);
  assert.equal(csv[0], 'Date,Description,Withdrawal,Deposit,Balance,Currency,Bank,Account Number');
  assert.equal(csv[12], '2030-01-02,SAMPLE 12,,1,112,USD,DBS,0000000007');
});

test('the preview limit cannot hide a balance failure on the last row', () => {
  const data = parseStatements(sample.replace('SAMPLE 12 1.00', 'SAMPLE 12 2.00'));
  assert.equal(previewData(data).rows.length, 10);
  assert.equal(data[0].balanceCheck.passed, true);
  assert.equal(data[1].balanceCheck.passed, false);
});

test('large preview amounts have grouped digits and cents while CSV remains numeric', () => {
  assert.equal(formatMoney(0), '0.00');
  assert.equal(formatMoney(1234567890.1), '1,234,567,890.10');
  assert.equal(formatMoney(12345678901.23), '12,345,678,901.23');
  assert.equal(formatMoney(-123456789012.34), '-123,456,789,012.34');
  const data = parseStatements([
    'DBS Bank Account Statement', 'Currency: SGD', 'Balance Brought Forward 0.00',
    '02-Jan-30 02-Jan-30 SAMPLE 123,456,789,012.34 123,456,789,012.34',
    'Balance Carried Forward 123,456,789,012.34'
  ].join('\n'));
  assert.equal(data[0].balanceCheck.passed, true);
  assert.equal(formatMoney(previewData(data).rows[0][5]), '123,456,789,012.34');
  assert.ok(downloadCSV(data).includes(',123456789012.34,123456789012.34,SGD,'));
});

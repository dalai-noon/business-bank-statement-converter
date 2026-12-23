import { unzipSync, strFromU8 } from 'fflate';
import test from 'node:test';
import assert from 'node:assert/strict';
import { planBatch, downloadWorkbook, formatMoney, accountSuffix, downloadName, downloadCSV, previewData } from '../src/exporters/download.js';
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
  assert.equal(rows[3][1], 'DBS 0007 SGD');
  assert.equal(rows[4][1], 'DBS 0007 USD');
  assert.equal(downloadName(data), '2030-01_DBS_0007_MULTI');
  assert.equal(accountSuffix({accountNumber:null}), 'XXXX');
  const usd = data.filter(s => s.currency === 'USD');
  assert.equal(downloadName(usd), '2030-01_DBS_0007_USD');
  assert.equal(previewData(usd).count, 12);
  assert.equal(previewData(usd).rows.length, 10);
  const archive = downloadCSV(data);
  assert.equal(archive.name, '2030-01_DBS_0007_MULTI.zip');
  const files = unzipSync(archive.data);
  assert.deepEqual(Object.keys(files), ['DBS 0007 SGD.csv', 'DBS 0007 USD.csv']);
  assert.equal(strFromU8(files['DBS 0007 SGD.csv']).split('\r\n').length, 5);
  assert.equal(strFromU8(files['DBS 0007 USD.csv']), downloadCSV(usd).data);
  const csv = downloadCSV(usd).data.split('\r\n');
  assert.equal(csv.length, 13);
  assert.equal(csv[0], 'Date,Payer/Payee,Description,Withdrawal,Deposit,Balance,Internal Classification,Remarks');
  assert.equal(csv[12], '2030-01-02,,SAMPLE 12,,1,112,,');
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
  assert.equal(formatMoney(previewData(data).rows[0][6]), '123,456,789,012.34');
  assert.ok(downloadCSV(data).data.includes(',123456789012.34,123456789012.34,,'));
});

function monthly(i) {
  const start = new Date(2030,i,1), end = new Date(2030,i+1,0);
  return {bank:'DBS', accountNumber:'0000000007', currency:'SGD', statementPeriod:{start,end},
    balanceCheck:{passed:true}, openingBalance:i, closingBalance:i+1,
    transactions:[{date:start, payerPayee:'Sample', description:'=test', incoming:1, balance:i+1}]};
}

test('six reversed months roll forward once with summary, dates and editable fields', () => {
  const input = [5,4,3,2,1,0,2].map(monthly);
  const plan = planBatch(input);
  assert.equal(plan.duplicates.length,1);
  assert.equal(plan.tabs.length,1);
  assert.equal(downloadName(input),'2030-01_to_2030-06_DBS_0007_SGD');
  const book = downloadWorkbook(input, {utils:{
    book_new:()=>({}), aoa_to_sheet:rows=>({rows}),
    book_append_sheet:(book,sheet,name)=>{book[name]=sheet.rows;}
  }});
  assert.equal(book.Summary.length,7);
  const rows = book['DBS 0007 SGD'];
  assert.deepEqual(rows.slice(1).map(row=>row[5]),[1,2,3,4,5,6]);
  assert.deepEqual(rows[1].slice(1),['Sample','=test','',1,1,'','']);
  assert.equal(downloadCSV(input).name,'2030-01_to_2030-06_DBS_0007_SGD.csv');
  assert.match(downloadCSV(input).data, /Sample,'=test/);
});

test('split discontinuities and prevent suffix collisions', () => {
  for (const change of [{openingBalance:2}, {statementPeriod:{}}, {balanceCheck:{passed:false}},
    {statementPeriod:monthly(0).statementPeriod,closingBalance:2}]) {
    assert.equal(planBatch([monthly(0),{...monthly(1),...change}]).tabs.length,2);
  }
  const gaps = planBatch([monthly(5),monthly(0),monthly(2),monthly(3)]).tabs;
  assert.deepEqual(gaps.map(t => t.reason), ['', 'Gap: 2030-02-01 to 2030-02-28', '', 'Gap: 2030-05-01 to 2030-05-31']);
  const mixed = [monthly(0),{...monthly(1),accountNumber:'1000000007'}];
  assert.equal(new Set(planBatch(mixed).tabs.map(t=>t.name)).size,2);
  const files = unzipSync(downloadCSV(mixed).data);
  assert.deepEqual(Object.keys(files), ['DBS 0007 SGD.csv','DBS 0007 SGD (2).csv']);
  for (const file of Object.values(files)) {
    assert.ok(strFromU8(file).split('\r\n').every(row => row.split(',').length === 8));
  }
});

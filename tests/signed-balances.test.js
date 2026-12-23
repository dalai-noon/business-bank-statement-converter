import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import * as library from '../src/core/index.js';
import { pageText } from '../src/extractors/pdfjs.js';
import { readBalance } from '../src/core/utils/balance.js';
import { planBatch, downloadCSV } from '../src/exporters/download.js';

const engines = [library];
for (const file of ['docs/browser-bundle.js', 'dist/BankStatementParser.gs']) {
  const context = {};
  vm.runInNewContext(readFileSync(file, 'utf8'), context);
  engines.push(context.BankStatementParser);
}

const formats = ['DBS', 'DBS split', 'OCBC', 'UOB', 'ANEXT daily', 'ANEXT running'];
const signs = ['-#', '(#)', '# DR', '#-', '\u2212#'];

function fixture(format, sign, next = false) {
  const negative = value => sign.replace('#', value);
  const month = next ? 'Feb' : 'Jan';
  const period = '01 ' + month + ' 2030 to ' + (next ? '28' : '31') + ' ' + month + ' 2030';
  const opening = next ? negative('1,001.00') : '5.00';
  const interim = next ? negative('1,002.00') : negative('1,003.00');
  const closing = next ? '3.00' : negative('1,001.00');
  const debit = next ? '1.00' : '1,008.00';
  const credit = next ? '1,005.00' : '2.00';
  const d = '02 ' + month, c = '03 ' + month;
  const totals = debit + ' ' + credit;

  if (format.startsWith('DBS')) {
    const row = (date, amount, balance) => {
      const key = date.replace(' ', '-') + '-30';
      return format === 'DBS split'
        ? [key + ' ' + balance, key + ' SAMPLE ' + amount]
        : [[key, key, 'SAMPLE', amount, balance].join(' ')];
    };
    return ['DBS Bank Account Statement', 'Account No: 0000000000',
      period.replaceAll(' ', '-').replace('-to-', ' to '), 'Currency: SGD',
      'Withdrawal Deposit Balance','Balance Brought Forward ' + opening,
      ...row(d, debit, interim), ...row(c, credit, closing), 'Total ' + totals,
      'Balance Carried Forward ' + closing].join('\n');
  }
  if (format === 'OCBC') return ['OCBC Bank','Statement of Account',
    'Business Growth Account ' + period,'Account No. 000000000000',
    'Date Date Description Cheque Withdrawal Deposit Balance', 'Balance B/F ' + opening,
    [d,d,'SAMPLE',debit,interim].join(' '),[c,c,'SAMPLE',credit,closing].join(' '),
    'Balance C/F ' + closing,'Total Withdrawals/Deposits ' + totals].join('\n');
  if (format === 'UOB') return ['UOB Statement of Account','Period ' + period,
    'Account Transaction Details','UOB DEMO 000-000-000-0',
    'Date Description Withdrawals Deposits Balance','SGD SGD SGD',
    '01 ' + month + ' Balance B/F ' + opening, [d,'SAMPLE',debit,interim].join(' '),
    [c,'SAMPLE',credit,closing].join(' '),'Total ' + totals + ' ' + closing].join('\n');

  const base = ['ANEXT Bank Account Statement','Account No: 000000000','Period: ' + period,'SGD'];
  const first = d + ' 2030 SAMPLE ' + debit + ' -';
  const last = c + ' 2030 SAMPLE - ' + credit;
  if (format === 'ANEXT daily') return [...base,'Account Summary','Opening Balance ' + opening,
    'Total Debit ' + debit,'Total Credit ' + credit,'of which Interest Earned 0.00',
    'Closing Balance ' + closing,'Date Description Debit Credit Daily Balance',
    first, interim, last + ' ' + closing].join('\n');
  return [...base,'Date Description Debit Credit Balance','Balance Brought Forward ' + opening,
    first + ' ' + interim, last + ' ' + closing, 'Balance Carried Forward ' + closing].join('\n');
}

for (const format of formats) {
  test(format + ' verifies overdraft entry, carry, repayment and all signed balance notations', () => {
    let ids;
    for (const sign of signs) {
      for (const engine of engines) {
        const first = engine.parseStatement(fixture(format, sign));
        const next = engine.parseStatement(fixture(format, sign, true));
        engine.assertStatementReadyForImport(first);
        engine.assertStatementReadyForImport(next, first.closingBalance);
        assert.equal(first.closingBalance, -1001);
        assert.equal(next.openingBalance, -1001);
        assert.equal(next.closingBalance, 3);
        const rows = [...first.transactions, ...next.transactions];
        assert.deepEqual(rows.map(r => r.balance), [-1003, -1001, -1002, 3]);
        assert.deepEqual(rows.map(r => [r.outgoing,r.incoming]),
          [[1008,null],[null,2],[1,null],[null,1005]]);
        ids ??= rows.map(r => r.txId);
        assert.deepEqual(rows.map(r => r.txId), ids);
        const damaged = fixture(format, sign).replace('1,003.00','1,004.00');
        assert.throws(() => engine.assertStatementReadyForImport(engine.parseStatement(damaged)));
        if (engine === library) {
          assert.equal(planBatch([next,first]).tabs.length,1);
          assert.match(downloadCSV([next,first]).data, /,-1003,,/);
        }
      }
    }
  });
}

test('Balance grammar rejects contradictory signs and movement placeholders', () => {
  for (const value of ['-', '--1.00', '1.00 DR-', '(1.00) DR', '-1.00 DR', '1,2.00', '1.00 extra']) {
    assert.throws(() => readBalance(value));
  }
  assert.equal(readBalance('1,234.56'),1234.56);
});

test('A signed movement cannot stand in for an unsigned withdrawal', () => {
  for (const format of formats) {
    const damaged = fixture(format, '-#').replace('SAMPLE 1,008.00', 'SAMPLE -1,008.00');
    assert.throws(() => library.assertStatementReadyForImport(library.parseStatement(damaged)), format);
  }
});

test('UOB keeps separately printed DR on an idle overdraft with blank movement totals', () => {
  const cell = (str, right, y) => ({str, transform:[1,0,0,1,right-20,y], width:20, height:10});
  const table = pageText([cell('Date Description Withdrawals Deposits Balance',30,60),
    ...[100,200,300].map(x => cell('SGD',x,45)),cell('Total',30,10),cell('2.00',300,10),cell('DR',325,10)]);
  const text = ['UOB Statement of Account','Period 01 Jan 2030 to 31 Jan 2030',
    'Account Transaction Details','UOB DEMO 000-000-000-0',
    table.replace('\nTotal','\n01 Jan Balance B/F 2.00 DR\nTotal')].join('\n');
  const idle = library.parseStatement(text);
  library.assertStatementReadyForImport(idle);
  assert.equal(idle.noActivity,true);
  assert.equal(idle.closingBalance,-2);
});

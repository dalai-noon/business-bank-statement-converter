import test from 'node:test';
import assert from 'node:assert/strict';
import { bankLayouts } from '../src/core/layouts.js';
import { ParserAnext, ParserDbs, ParserOcbc, ParserUob, parseStatement } from '../src/core/index.js';

test('Current layout wins overlaps and remains the default without retrying failures', () => {
  const current = {
    id: 'current', matches: text => text.startsWith('current'),
    parse(text) {
      if (text === 'current damaged') throw new Error('Damaged');
      return { passed: false };
    }
  };
  const legacy = { id:'legacy', matches: s => s !== 'unknown', parse: () => ({ passed:true }) };
  const router = bankLayouts(current, legacy, { ...legacy, id:'other', matches:s => s === 'ambiguous' });
  assert.equal(router.identify('unknown'), 'current');
  assert.equal(router.identify('current legacy'), 'current');
  assert.equal(router.parse('current').passed, false);
  assert.throws(() => router.parse('current damaged'), /Damaged/);
  assert.throws(() => router.parse('ambiguous'), /Ambiguous/);
  assert.throws(() => bankLayouts(current, current), /Duplicate/);
  assert.equal(router.parse('legacy').passed, true);
});

test('Every bank keeps its default and recognizes only its documented alternatives', () => {
  for (const [parser, current, standard, variation] of [
    [ParserAnext, 'daily-balance', 'Account Summary\nBalance Brought Forward', 'Balance Brought Forward'],
    [ParserDbs, 'combined-row', '01-Jan-30 01-Jan-30 SAMPLE 2.00 3.00', '01-Jan-30 -3.00'],
    [ParserOcbc, 'business-growth', 'Date Date Description Cheque Withdrawal Deposit Balance', 'DateDateDescriptionChequeWithdrawalDepositBalance'],
    [ParserUob, 'sgd-transactions', 'Date Description Withdrawals Deposits Balance', 'DateDescriptionWithdrawalsDepositsBalance']
  ]) {
    const layouts = parser.layouts;
    assert.equal(layouts.current, current);
    assert.equal(layouts.identify(standard), current);
    assert.equal(layouts.identify('unclassified'), current);
    assert.equal(layouts.identify(variation), layouts.ids[1]);
    assert.ok(Object.isFrozen(layouts.ids));
  }
});

test('DBS overdraft survives a month boundary and a change of row layout', () => {
  const parse = lines => parseStatement(['DBS Bank Account Statement','Currency: SGD',
    'Withdrawal Deposit Balance', ...lines].join('\n'));
  const first = parse(['Balance Brought Forward 5.00','31-Jan-30 31-Jan-30 SAMPLE 8.00 -3.00',
    'Total 8.00 0.00','Balance Carried Forward -3.00']);
  const next = parse(['Balance Brought Forward -3.00','01-Feb-30 -2.00','01-Feb-30 SAMPLE 1.00',
    '02-Feb-30 02-Feb-30 SAMPLE 4.00 2.00','Total 0.00 5.00','Balance Carried Forward 2.00']);
  assert.ok(first.balanceCheck.passed && next.balanceCheck.passed);
  assert.equal(first.closingBalance, -3);
  assert.equal(next.openingBalance, first.closingBalance);
  assert.deepEqual(next.transactions.map(t => t.incoming), [1,4]);
});

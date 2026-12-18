import assert from 'node:assert/strict';
import test from 'node:test';
import parser from 'business-bank-statement-parser/anext';
import { parseStatement, toRows, checkStatementContinuity, assertStatementReadyForImport } from 'business-bank-statement-parser';

test('parser-anext regression', () => {
  const parse = text => parser.parse(text);
  const valid = `
ANEXT BANK Account Statement
Account No: 123456789
Period: 01 Jul 2026 to 31 Jul 2026
SGD
Account Summary
Opening Balance 100.00
Total Debit 20.00
Total Credit 25.04
of which Interest Earned 0.04
Closing Balance 105.04
Date Description Debit Credit Daily Balance
01 Jul 2026 Incoming PAYNOW From SAMPLE CUSTOMER (Account Ending 1111) - 25.00
01 Jul 2026 Outgoing FAST Transfer to SAMPLE SUPPLIER (Account Ending 2222) 20.00 -
Page 2/2
ANEXT.com.sg
02 Jul 2026 Interest Earned - 0.04
105.04
`;

  const ok = parse(valid);
  assert.strictEqual(ok.transactions.length, 3, 'first transaction after a page marker must not be dropped');
  assert.strictEqual(ok.balanceCheck.passed, true, ok.balanceCheck.reason);
  assert.deepStrictEqual(JSON.parse(JSON.stringify(ok.balanceCheck.parsedTotals)), {
    debit: 20,
    credit: 25.04,
    interest: 0.04
  });

  const droppedPageFirstRow = valid.replace('02 Jul 2026 Interest Earned - 0.04\n', '');
  const missing = parse(droppedPageFirstRow);
  assert.strictEqual(missing.balanceCheck.passed, false);
  assert.match(missing.balanceCheck.reason, /running balance breaks at transaction 2/i);

  const wrongAmount = valid.replace('- 25.00', '- 24.00');
  const amountMismatch = parse(wrongAmount);
  assert.strictEqual(amountMismatch.balanceCheck.passed, false);
  assert.match(amountMismatch.balanceCheck.reason, /running balance breaks at transaction 3/i);
  assert.equal(amountMismatch.balanceCheck.parsedTotals.credit, 24.04);

  assert.equal(checkStatementContinuity({openingBalance: 100}, 99.99).ok, false);
  assert.throws(() => assertStatementReadyForImport(parse(wrongAmount), 100), /validation failed/i);
});

test('ANEXT strips repeated period headers without losing a transaction or payee', () => {
  const header = 'DEMO HOLDER PTE. LTD. Period: 01 Jan 2030 to 31 Jan 2030';
  for (const modern of [true, false]) {
    const statement = [
      'ANEXT Bank Account Statement', header, 'SGD',
      ...(modern ? ['Account Summary', 'Opening Balance 5.00', 'Closing Balance 7.00',
        'Total Debit 0.00', 'Total Credit 2.00', 'of which Interest Earned 0.00']
        : ['01 Jan 2030 Balance Brought Forward 5.00']),
      '02 Jan 2030 Incoming FAST From SAMPLE PTE. LTD. - 1.00' + (modern ? '' : ' 6.00'),
      header,
      '03 Jan 2030 Incoming FAST From ANOTHER PTE. LTD. - 1.00' + (modern ? '' : ' 7.00'),
      header.replace(' Period:', '\nPeriod:'),
      header
    ].join('\n');
    const parsed = parser.parse(statement);
    assert.equal(parsed.balanceCheck.passed, true);
    assert.equal(parsed.transactions.length, 2);
    assert.equal(parsed.transactions[1].description, 'Incoming FAST From ANOTHER PTE. LTD.');
    assert.doesNotMatch(JSON.stringify(parsed.transactions), /HOLDER|Period:/i);
    const inline = statement.replace('\n' + header + '\n03 Jan', ' ' + header + '\n03 Jan');
    assert.deepEqual(parser.parse(inline).transactions, parsed.transactions);
    const split = statement.replaceAll(' Period:', '\nPeriod:');
    assert.deepEqual(parser.parse(split).transactions, parsed.transactions);
  }
});

test('ANEXT daily balances survive inline and grouped amounts without inventing intraday figures', () => {
  const text = [
    'ANEXT Bank Account Statement', 'SGD', 'Account Summary', 'Opening Balance 10.00',
    'Total Debit 12.00', 'Total Credit 3.00', 'of which Interest Earned 0.00',
    'Closing Balance 1.00', 'Date Description Debit Credit Daily Balance',
    '01 Jan 2030 DEMO CREDIT - 2.00 0.00', '01 Jan 2030 DEMO DEBIT 12.00 -',
    '02 Jan 2030 DEMO CREDIT', '02 Jan 2030 DEMO CREDIT',
    '- 0.50', '- 0.50', '1.00'
  ].join('\n');
  const s = parseStatement(text);
  assertStatementReadyForImport(s);
  assert.deepEqual(toRows(s, { columns:['balance'], includeHeaders:false }), [[''],[0],[''],[1]]);
  const noDaily = parseStatement(text.replace('2.00 0.00', '2.00').replace(/\n1\.00$/, ''));
  assert.deepEqual(noDaily.transactions.map(t => t.txId), s.transactions.map(t => t.txId));
  assert.ok(noDaily.transactions.every(t => t.balance === null));
  for (const damaged of [
    text.replace('2.00 0.00', '2.00 0.01'),
    text.replace('12.00 -', '12.00 - 0.01'),
    text.replace('Closing Balance 1.00', 'Missing')
  ]) assert.throws(() => assertStatementReadyForImport(parseStatement(damaged)), /validation failed/i);
});

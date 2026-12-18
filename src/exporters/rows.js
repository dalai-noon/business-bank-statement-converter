import { dayKey } from '../core/utils/normalize.js';

const defaults = ['txId', 'bank', 'accountNumber', 'date', 'currency', 'description',
  'payerPayee', 'outgoing', 'incoming', 'balance', 'type'];

export function toRows(input, { columns = defaults, currencies, includeHeaders = true } = {}) {
  const rows = includeHeaders ? [columns.slice()] : [];
  for (const statement of Array.isArray(input) ? input : [input]) {
    if (currencies && !currencies.includes(statement.currency)) continue;
    for (const tx of statement.transactions) {
      const row = { ...tx, bank: statement.bank, accountNumber: statement.accountNumber,
        currency: statement.currency, date: dayKey(tx.date) };
      rows.push(columns.map(key => row[key] ?? ''));
    }
  }
  return rows;
}

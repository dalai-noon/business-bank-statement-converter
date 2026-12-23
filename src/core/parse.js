import { validateStatementBalance } from './balanceCheck.js';
import { dayKey, splitCurrencySections, transactionId } from './utils/normalize.js';

export function parseMany(parser, text, { includeZeroBalances = false } = {}) {
  const sections = parser.splitCurrencySections?.(text) ?? splitCurrencySections(text);
  const results = [];
  for (const section of sections) {
    const statement = parser.parseSection
      ? parser.parseSection(section.text, text, section.currency)
      : parser.parse(section.text);
    statement.parserVersion = parser.VERSION;
    statement.currency = section.currency;
    const counts = new Map();
    for (const row of statement.transactions) {
      const date = dayKey(row.date);
      const index = counts.get(date) || 0;
      row.txId = transactionId(statement, row, index);
      counts.set(date, index + 1);
    }
    statement.balanceCheck = validateStatementBalance(statement);
    if (!includeZeroBalances && statement.bank !== 'UOB' && !statement.transactions.length &&
        statement.openingBalance === 0 && statement.closingBalance === 0) continue;
    results.push(statement);
  }
  return results;
}

export function parseOne(parser, text) {
  const statements = parseMany(parser, text, { includeZeroBalances: true });
  return statements.find(s => s.currency === 'SGD') || statements[0];
}

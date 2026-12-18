import { dayKey } from '../core/utils/normalize.js';
import { toRows } from './rows.js';
import { toCSV } from './csv.js';

const columns = ['date', 'description', 'outgoing', 'incoming', 'balance', 'currency', 'bank', 'accountNumber'];
const headers = ['Date', 'Description', 'Withdrawal', 'Deposit', 'Balance', 'Currency', 'Bank', 'Account Number'];

const money = new Intl.NumberFormat('en-SG', {
  useGrouping: true, minimumFractionDigits: 2, maximumFractionDigits: 2
});

export function formatMoney(value) {
  return money.format(value);
}

export function accountSuffix(statement) {
  const digits = String(statement.accountNumber || '').replace(/\D/g, '');
  return digits.length > 4 ? digits.slice(-4) : 'XXXX';
}

export function downloadName(statements) {
  const first = statements[0];
  const end = first.statementPeriod?.end || first.transactions.at(-1)?.date || first.statementPeriod?.start;
  const month = dayKey(end).slice(0, 7) || 'UNDATED';
  const currency = statements.length > 1 ? 'MULTI' : first.currency;
  return [month, first.bank, accountSuffix(first), currency].join('_');
}

export function previewData(statements) {
  const rows = [];
  let count = 0;
  for (const statement of statements) {
    count += statement.transactions.length;
    if (rows.length >= 10) continue;
    const sample = { ...statement, transactions: statement.transactions.slice(0, 10 - rows.length) };
    rows.push(...toRows(sample, { includeHeaders: false,
      columns: ['date', 'currency', 'description', 'outgoing', 'incoming', 'balance'] }));
  }
  return { rows, count };
}

export function downloadCSV(statements) {
  return headers.join(',') + '\r\n' + toCSV(statements, { columns, includeHeaders: false, escapeFormulas: true });
}

export function downloadWorkbook(statements, xlsx) {
  const book = xlsx.utils.book_new();
  for (const statement of statements) {
    const rows = toRows(statement, { columns, includeHeaders: false });
    for (const row of rows) {
      // Convert calendar dates directly to Excel day numbers without a time-zone shift.
      if (row[0]) row[0] = Date.parse(row[0] + 'T00:00:00Z') / 86400000 + 25569;
      row[7] = String(row[7]);
    }
    const sheet = xlsx.utils.aoa_to_sheet([headers, ...rows]);
    sheet['!cols'] = [16, 55, 17, 17, 17, 12, 12, 22].map(wch => ({ wch }));
    sheet['!autofilter'] = { ref: sheet['!ref'] };
    for (let i = 2; i <= rows.length + 1; i++) {
      if (sheet['A' + i]?.t === 'n') sheet['A' + i].z = 'dd mmm yyyy';
      for (const column of ['C', 'D', 'E']) {
        const cell = sheet[column + i];
        if (cell?.t === 'n') {
          cell.z = '#,##0.00';
          // Leave room for grouping, cents and the filter control.
          const width = sheet['!cols'][column.charCodeAt(0) - 65];
          width.wch = Math.max(width.wch, formatMoney(cell.v).length + 4);
        }
      }
    }
    xlsx.utils.book_append_sheet(book, sheet, statement.currency);
  }
  return book;
}

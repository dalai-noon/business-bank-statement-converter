import { zipSync, strToU8 } from 'fflate';
import { dayKey } from '../core/utils/normalize.js';
import { toRows } from './rows.js';
import { toCSV } from './csv.js';

const columns = ['date', 'payerPayee', 'description', 'outgoing', 'incoming', 'balance', 'classification', 'remarks'];
const headers = ['Date', 'Payer/Payee', 'Description', 'Withdrawal', 'Deposit', 'Balance', 'Internal Classification', 'Remarks'];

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

const start = s => dayKey(s.statementPeriod?.start);
const end = s => dayKey(s.statementPeriod?.end);
const month = s => (end(s) || dayKey(s.transactions.at(-1)?.date) || start(s)).slice(0, 7) || 'UNDATED';
const identity = s => JSON.stringify([s.bank, s.accountNumber, s.currency]);
const cents = value => Math.round(value * 100);

function breakReason(previous, current) {
  if (!/^\d{5,}$/.test(current.accountNumber)) return 'Account unverified';
  for (const s of [previous, current]) {
    if (!s.balanceCheck.passed) return 'Balance check failed';
    if (!start(s) || !end(s) || start(s) > end(s) ||
        s.transactions.some(t => dayKey(t.date) < start(s) || dayKey(t.date) > end(s))) return 'Period unverified';
  }
  if (start(current) <= end(previous)) return 'Overlapping periods';
  const day = 86400000;
  const missingStart = Date.parse(end(previous)) + day;
  const next = Date.parse(start(current));
  if (next > missingStart) {
    const iso = time => new Date(time).toISOString().slice(0, 10);
    return 'Gap: ' + iso(missingStart) + ' to ' + iso(next - day);
  }
  if (!Number.isFinite(previous.closingBalance) || !Number.isFinite(current.openingBalance) ||
      cents(previous.closingBalance) !== cents(current.openingBalance)) return 'Balances do not connect';
  return '';
}

// Use the complete account identifier for grouping. Suffixes are display labels only.
export function planBatch(input) {
  const groups = new Map(), tabs = [], duplicates = [], seen = new Set();
  for (const s of input) {
    const key = identity(s);
    const fingerprint = JSON.stringify([key, start(s), end(s), s.openingBalance, s.closingBalance, s.transactions]);
    if (s.accountNumber && start(s) && end(s) && s.balanceCheck.passed) {
      if (seen.has(fingerprint)) { duplicates.push(s); continue; }
      seen.add(fingerprint);
    }
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(s);
  }
  const used = new Set();
  for (const group of groups.values()) {
    group.sort((a,b) => start(a).localeCompare(start(b)) || end(a).localeCompare(end(b)));
    const first = group[0];
    const base = [first.bank, accountSuffix(first), first.currency].join(' ');
    const reasons = group.map((s, i) => i ? breakReason(group[i-1], s) : '');
    const split = reasons.some(Boolean);
    for (const [index, statements] of (split ? group.map(s => [s]) : [group]).entries()) {
      const reason = reasons[index];
      const label = split ? base + ' ' + month(statements[0]) : base;
      let name = label.slice(0,31);
      for (let n = 2; used.has(name); n++) {
        const suffix = ' (' + n + ')';
        name = label.slice(0,31 - suffix.length) + suffix;
      }
      used.add(name);
      const continuity = reason || (index ? 'Continuous' : group.length > 1 ? 'Start' : 'Single');
      tabs.push({name, statements, reason, continuity: split ? continuity : 'Continuous'});
    }
  }
  return {tabs, duplicates, statements: tabs.flatMap(tab => tab.statements)};
}

export function downloadName(statements) {
  const first = statements[0];
  const months = statements.map(month).sort();
  const range = months[0] === months.at(-1) ? months[0] : months[0] + '_to_' + months.at(-1);
  const same = statements.every(s => s.bank === first.bank && s.accountNumber === first.accountNumber);
  const currency = statements.every(s => s.currency === first.currency) ? first.currency : 'MULTI';
  return [range, ...(same ? [first.bank, accountSuffix(first)] : ['MULTI-ACCOUNT']), currency].join('_');
}

export function previewData(statements) {
  const rows = [];
  let count = 0;
  const { tabs } = planBatch(statements);
  for (const tab of tabs) for (const statement of tab.statements) {
    count += statement.transactions.length;
    if (rows.length >= 10) continue;
    const sample = { ...statement, transactions: statement.transactions.slice(0, 10 - rows.length) };
    rows.push(...toRows(sample, { includeHeaders: false,
      columns: ['date', 'payerPayee', 'description', 'outgoing', 'incoming', 'balance'] }).map(([date, ...rest]) => [date, tab.name, ...rest]));
  }
  return { rows, count, tabCount: tabs.length };
}

export function downloadCSV(input) {
  const { statements, tabs } = planBatch(input);
  const base = downloadName(statements);
  const csv = tab => headers.join(',') + '\r\n' +
    toCSV(tab.statements, { columns, includeHeaders: false, escapeFormulas: true });
  if (tabs.length === 1) {
    return { name: base + '.csv', type: 'text/csv;charset=utf-8', data: csv(tabs[0]) };
  }
  const files = Object.fromEntries(tabs.map(tab => [tab.name + '.csv', strToU8(csv(tab))]));
  return { name: base + '.zip', type: 'application/zip', data: zipSync(files, {level: 1}) };
}

export function downloadWorkbook(input, xlsx) {
  const book = xlsx.utils.book_new();
  const {tabs, statements} = planBatch(input);
  const summary = [['Worksheet', 'Start', 'End', 'Opening', 'Withdrawals', 'Deposits', 'Closing', 'Balance Check', 'Continuity']];
  function append(name, rows, widths, amounts) {
    const sheet = xlsx.utils.aoa_to_sheet(rows);
    sheet['!cols'] = widths.map(wch => ({wch}));
    sheet['!autofilter'] = {ref: sheet['!ref']};
    for (let i = 2; i <= rows.length; i++) {
      for (const column of amounts) {
        const cell = sheet[column + i];
        if (cell?.t === 'n') {
          cell.z = '#,##0.00';
          const width = sheet['!cols'][column.charCodeAt(0) - 65];
          width.wch = Math.max(width.wch, formatMoney(cell.v).length + 4);
        }
      }
    }
    xlsx.utils.book_append_sheet(book, sheet, name);
    return sheet;
  }
  if (statements.length > 1 || statements[0]?.noActivity) {
    for (const tab of tabs) for (const s of tab.statements) {
      const total = field => s.transactions.reduce((sum,t) => sum + cents(t[field] || 0), 0) / 100;
      summary.push([tab.name, start(s), end(s), s.openingBalance, total('outgoing'), total('incoming'),
        s.closingBalance, s.noActivity ? 'Passed (inactive)' : s.balanceCheck.passed ? 'Passed' : 'Failed', tab.continuity]);
    }
    append('Summary', summary, [33,15,15,17,17,17,17,19,36], 'DEFG');
  }
  for (const tab of tabs) {
    const rows = toRows(tab.statements, {columns, includeHeaders:false});
    for (const row of rows) if (row[0]) row[0] = Date.parse(row[0] + 'T00:00:00Z') / 864e5 + 25569;
    const sheet = append(tab.name, [headers, ...rows], [16,30,55,17,17,17,28,40], 'DEF');
    for (let i = 2; i <= rows.length + 1; i++) if (sheet['A'+i]?.t === 'n') sheet['A'+i].z = 'dd mmm yyyy';
  }
  return book;
}

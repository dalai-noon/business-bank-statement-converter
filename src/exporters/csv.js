import { toRows } from './rows.js';

function escapeCell(value, safe) {
  let text = String(value);
  if (safe && typeof value === 'string' && /^\s*[=+@-]/.test(text)) text = "'" + text;
  return /[",\r\n]/.test(text) ? '"' + text.replace(/"/g, '""') + '"' : text;
}

export function toCSV(input, options = {}) {
  return toRows(input, options).map(row =>
    row.map(value => escapeCell(value, options.escapeFormulas)).join(',')
  ).join('\r\n');
}

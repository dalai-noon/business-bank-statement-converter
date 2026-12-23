// Use this grammar only in balance positions. A standalone dash in a
// debit/credit column is a placeholder, never a sign on the next column.
export const magnitude = '(?:\\d{1,3}(?:,\\d{3})+|\\d+)\\.\\d{2}';
export const balanceField = '((?:[-\\u2212]' + magnitude + '|\\(' + magnitude +
  '\\)|' + magnitude + '(?:[ \\t]*DR|-)?))';
export const balanceToken = new RegExp('^' + balanceField + '$', 'i');
export const closingField = new RegExp('(?:Balance Carried Forward|Closing Balance)\\s+' +
  balanceField + '(?=\\s|$)', 'i');

export function readBalance(value) {
  if (!balanceToken.test(value)) throw new Error('Invalid balance format.');
  const negative = /^[-\u2212(]|(?:DR|-)$/i.test(value);
  const number = Number(value.replace(/[^\d.]/g, ''));
  if (!Number.isFinite(number)) throw new Error('Invalid balance amount.');
  return negative && number ? -number : number;
}

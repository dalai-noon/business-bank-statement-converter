import { balanceField, magnitude, readBalance } from '../utils/balance.js';
import { tableLayouts } from '../layouts.js';
import { parseOne, parseMany } from '../parse.js';
import { validateStatementBalance } from '../balanceCheck.js';
import { parseDate, toNumber, headingNormalizer, compactHeading } from '../utils/normalize.js';

const normalizeHeadings = headingNormalizer([
  'Account Transaction Details', 'Date Description Withdrawals Deposits Balance', 'SGD SGD SGD'
]);

const heading = /^Date Description Withdrawals Deposits Balance$/i;
const details = /^Account Transaction Details$/i;
const amount = '(' + magnitude + ')';
const opening = new RegExp('^\\d{1,2} [a-z]{3} Balance B/F ' + balanceField + '$', 'i');
const transaction = new RegExp('^(\\d{1,2} [a-z]{3}) (.+) ' + amount + ' ' + balanceField + '$', 'i');
const totals = new RegExp('^Total ' + [amount, amount, balanceField].join(' ') + '$', 'i');

function statementDate(value, start, end) {
  if (!start || !end) return null;
  const date = parseDate(value + ' ' + start.getFullYear());
  if (!date || date.getDate() !== parseInt(value, 10)) return null;
  if (date < start) date.setFullYear(end.getFullYear());
  return date >= start && date <= end ? date : null;
}

const layouts = tableLayouts('sgd-transactions', heading, normalizeHeadings);

export const ParserUob = {
  layouts,
  VERSION: '1.2.0',
  BANK_NAME: 'UOB',

  detect(text) {
    const compact = compactHeading(text);
    return (compact.includes('unitedoverseasbank') || /\bU\s*O\s*B\b/i.test(text)) &&
      compact.includes('accounttransactiondetails') &&
      (compact.includes('statementofaccount') || compact.includes('datedescriptionwithdrawalsdepositsbalance'));
  },

  // One SGD account per statement. Ignore the overview and the notices section.
  splitCurrencySections(text) {
    return [{ currency: 'SGD', text }];
  },

  parse(text) {
    return layouts.parse(text, this);
  },

  _parseTable(text) {
    const lines = text.split(/\r?\n/).map(line => line.trim().replace(/\s+/g, ' ')).filter(Boolean);
    const period = lines.join(' ').match(/\bPeriod\s*:?\s*(\d{1,2} [a-z]{3} \d{4}) to (\d{1,2} [a-z]{3} \d{4})/i);
    const start = period && parseDate(period[1]);
    const end = period && parseDate(period[2]);
    const transactions = [];
    let accountNumber = null, openingBalance = null, closingBalance = null;
    let previous = null, statementTotals = null, state = 'overview', invalid = false;

    for (const line of lines) {
      if (details.test(line)) {
        state = 'account';
        continue;
      }
      if (state === 'overview') continue;
      if (state === 'account') {
        const id = line.match(/\b(\d{3}-\d{3}-\d{3}-\d)\b/);
        if (id) {
          const number = id[1].replace(/-/g, '');
          if (accountNumber && accountNumber !== number) throw new Error('Multiple UOB accounts require separate parsing.');
          accountNumber = number;
        }
        if (heading.test(line)) state = 'currency';
        continue;
      }
      if (state === 'currency') {
        if (!/^SGD SGD SGD$/i.test(line)) throw new Error('Unsupported UOB currency or column layout.');
        state = 'rows';
        continue;
      }
      if (/^Page \d+ of \d+|^United Overseas Bank|^Continue|^[- *]*End of Transaction/i.test(line)) {
        state = 'overview';
        continue;
      }
      const first = line.match(opening);
      if (first) {
        if (previous !== null && previous !== readBalance(first[1])) invalid = true;
        previous = readBalance(first[1]);
        if (openingBalance === null) openingBalance = previous;
        continue;
      }
      const summary = line.match(totals);
      if (summary) {
        if (statementTotals) invalid = true;
        statementTotals = { debit: toNumber(summary[1]), credit: toNumber(summary[2]) };
        closingBalance = readBalance(summary[3]);
        state = 'overview';
        continue;
      }
      const match = line.match(transaction);
      if (match) {
        const date = statementDate(match[1], start, end);
        const printedAmount = toNumber(match[3]);
        const balance = readBalance(match[4]);
        const delta = Math.round((balance - previous) * 100);
        const row = {
          date, description: match[2], payerPayee: '', balance, printedAmount,
          outgoing: delta < 0 ? printedAmount : null,
          incoming: delta >= 0 ? printedAmount : null
        };
        if (!date || previous === null || Math.abs(delta) !== Math.round(printedAmount * 100)) {
          row.parseWarning = 'Invalid UOB date or printed amount disagrees with balance movement.';
        }
        transactions.push(row);
        previous = balance;
      } else if (/^\d{1,2} [a-z]{3}\b|^Total\b/i.test(line) || !transactions.length) {
        invalid = true;
      } else {
        transactions[transactions.length - 1].description += ' ' + line;
      }
    }
    if ((invalid || !accountNumber) && transactions.length) {
      transactions[0].parseWarning = 'Incomplete UOB account or transaction layout.';
    }
    const statement = { bank: 'UOB', currency: 'SGD', accountNumber, statementPeriod: { start, end },
      openingBalance, closingBalance, transactions, statementTotals };
    if (!transactions.length && !invalid && accountNumber && start && end && start <= end &&
        openingBalance !== null && openingBalance === closingBalance &&
        statementTotals?.debit === 0 && statementTotals.credit === 0) {
      statement.noActivity = true;
    }
    statement.balanceCheck = validateStatementBalance(statement);
    return statement;
  },

  guessType() { return ''; }
};

export default ParserUob;

export const parseStatement = text => parseOne(ParserUob, text);
export const parseStatements = (text, options) => parseMany(ParserUob, text, options);

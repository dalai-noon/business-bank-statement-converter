import { balanceField, magnitude, readBalance } from '../utils/balance.js';
import { tableLayouts } from '../layouts.js';
import { parseOne, parseMany } from '../parse.js';
import { validateStatementBalance } from '../balanceCheck.js';
import { parseDate, toNumber, headingNormalizer, compactHeading } from '../utils/normalize.js';

const normalizeHeadings = headingNormalizer([
  'Business Growth Account', 'Account No', 'Date Date Description Cheque Withdrawal Deposit Balance',
  'Balance B/F', 'Balance C/F', 'Total Withdrawals/Deposits'
]);

const period = /^Business Growth Account (\d{1,2} [a-z]{3} \d{4}) to (\d{1,2} [a-z]{3} \d{4})$/i;
const account = /^Account No\.? *:? *(\d{12})$/i;
const heading = /^Date Date Description Cheque Withdrawal Deposit Balance$/i;
const money = '(' + magnitude + ')';
const opening = new RegExp('^Balance B/F ' + balanceField + '$', 'i');
const closing = new RegExp('^Balance C/F ' + balanceField + '$', 'i');
const totals = new RegExp('^Total Withdrawals/Deposits ' + money + ' ' + money + '$', 'i');
const detail = new RegExp('^(\\d{1,2} [a-z]{3}) \\d{1,2} [a-z]{3} (.+) ' + money + ' ' + balanceField + '$', 'i');

function checkedDate(value) {
  const date = parseDate(value);
  if (!date || date.getDate() !== parseInt(value, 10)) throw new Error('Invalid OCBC date.');
  return date;
}

function normalizeTable(text) {
  return normalizeHeadings(text)
      .replace(/^Business Growth Account[ \t]*\r?\n[ \t]*(?=\d{1,2} [a-z]{3} \d{4} to )/gim, 'Business Growth Account ')
      .replace(/^Date Date Description Cheque\s+Withdrawal Deposit Balance\s*$/gim, 'Date Date Description Cheque Withdrawal Deposit Balance');
}

const layouts = tableLayouts('business-growth', heading, normalizeTable);

export const ParserOcbc = {
  layouts,
  VERSION: '1.1.0',
  BANK_NAME: 'OCBC',

  detect(text) {
    const compact = compactHeading(text);
    const table = compact.includes('datedatedescriptionchequewithdrawaldepositbalance');
    if (!compact.includes('businessgrowthaccount')) return false;
    if (compact.includes('ocbcbank') && (compact.includes('statementofaccount') || table)) return true;
    // The logo may be an image. Require the full Business Growth table,
    // account format and printed summary before routing without a wordmark.
    return table && /accountno[.:]*\d{12}/.test(compact) &&
      compact.includes('balanceb/f') && compact.includes('balancec/f') &&
      compact.includes('totalwithdrawals/deposits');
  },

  // The supported Business Growth layout is an SGD account. Currency codes
  // in payment references or the abbreviation guide are not table headings.
  splitCurrencySections(text) {
    return [{ currency: 'SGD', text }];
  },

  parse(text) {
    return layouts.parse(text, this);
  },

  _parseTable(text) {
    const transactions = [];
    let start, end, accountNumber, pagePeriod, pageAccount;
    let openingBalance = null, closingBalance = null, statementTotals = null;
    let previous = null, state = 'header';

    const footer = /^(?:Please |Deposit Insurance|OCBC Bank|Page \d+ of )/i;
    for (const raw of text.split(/\r?\n/)) {
      const line = raw.trim().replace(/\s+/g, ' ');
      if (!line) continue;
      // A closing balance can end a page before the printed totals.
      // Require a fresh matching table header before accepting delayed totals.
      const range = line.match(period);
      if (state === 'summary' && (footer.test(line) || range)) {
        state = 'summaryHeader';
        pageAccount = pagePeriod = false;
      }
      if (state === 'summaryHeader' && /^(?:Balance [BC]\/F|Total Withdrawals|\d{1,2} [a-z]{3} \d{1,2} )/i.test(line)) {
        throw new Error('Unexpected OCBC data before summary header.');
      }
      if (range) {
        const from = checkedDate(range[1]), to = checkedDate(range[2]);
        if (from > to || (start && (+start !== +from || +end !== +to))) {
          throw new Error('Inconsistent OCBC statement periods.');
        }
        start = from;
        end = to;
        pagePeriod = true;
        if (state !== 'summaryHeader') state = 'header';
        continue;
      }
      const id = line.match(account);
      if (id) {
        if (accountNumber && accountNumber !== id[1]) throw new Error('Mixed OCBC accounts.');
        accountNumber = id[1];
        pageAccount = true;
        continue;
      }
      if (heading.test(line)) {
        if (!pageAccount || !pagePeriod || (closingBalance !== null && state !== 'summaryHeader')) {
          throw new Error('Missing or unexpected OCBC page header.');
        }
        pageAccount = pagePeriod = false;
        state = state === 'summaryHeader' ? 'summary' : 'rows';
        continue;
      }
      if (state === 'header' || state === 'summaryHeader') continue;
      if (state === 'summary') {
        const summary = line.match(totals);
        if (!summary) throw new Error('Missing OCBC withdrawal/deposit totals.');
        statementTotals = { debit: toNumber(summary[1]), credit: toNumber(summary[2]) };
        state = 'header';
        continue;
      }
      if (footer.test(line)) {
        state = 'header';
        continue;
      }
      const first = line.match(opening);
      if (first) {
        if (previous !== null) throw new Error('Duplicate OCBC opening balance.');
        previous = openingBalance = readBalance(first[1]);
        continue;
      }
      const last = line.match(closing);
      if (last) {
        closingBalance = readBalance(last[1]);
        state = 'summary';
        continue;
      }
      const row = line.match(detail);
      if (!row) {
        if (!transactions.length || /^\d{1,2} [a-z]{3} \d{1,2} |^Balance [BC]\/F|^Total Withdrawals/i.test(line)) {
          throw new Error('Unreadable OCBC transaction or balance.');
        }
        transactions[transactions.length - 1].description += ' ' + line;
        continue;
      }
      // Use the posting date, not the adjacent value date.
      let date = checkedDate(row[1] + ' ' + start.getFullYear());
      if (date < start) date = checkedDate(row[1] + ' ' + end.getFullYear());
      if (date < start || date > end) throw new Error('OCBC posting outside statement period.');
      const printedAmount = toNumber(row[3]), balance = readBalance(row[4]);
      const delta = Math.round(balance * 100) - Math.round(previous * 100);
      const tx = { date, description: row[2], payerPayee: '', printedAmount, balance,
        outgoing: delta < 0 ? printedAmount : null, incoming: delta >= 0 ? printedAmount : null };
      if (previous === null || Math.abs(delta) !== Math.round(printedAmount * 100)) {
        tx.parseWarning = 'OCBC printed amount disagrees with balance movement.';
      }
      transactions.push(tx);
      previous = balance;
    }
    if (!statementTotals) throw new Error('Incomplete OCBC statement summary.');
    const statement = { bank: 'OCBC', currency: 'SGD', accountNumber, statementPeriod: { start, end },
      openingBalance, closingBalance, statementTotals, transactions };
    statement.balanceCheck = validateStatementBalance(statement);
    return statement;
  },

  guessType() { return ''; }
};

export default ParserOcbc;
export const parseStatement = text => parseOne(ParserOcbc, text);
export const parseStatements = (text, options) => parseMany(ParserOcbc, text, options);

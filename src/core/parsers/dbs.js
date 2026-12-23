import { balanceField, balanceToken, closingField, readBalance } from '../utils/balance.js';
import { bankLayouts } from '../layouts.js';
import { parseOne, parseMany } from '../parse.js';
import { validateStatementBalance } from '../balanceCheck.js';
import { parseDate, toNumber, primarySection } from '../utils/normalize.js';

/**
 * dbs.js
 * -----------------------------------------------------------------------
 * Deterministic parser for DBS Business "Account Statement" PDFs, written
 * against how Google Drive OCR renders the current layout.
 *
 * Visual columns: Transaction Date | Value Date | Transaction Details |
 * Withdrawal | Deposit | Balance. OCR flattens each transaction into a
 * jumbled block, e.g.:
 *
 *   Balance Brought Forward 0.00
 *   04-May-30 125.00                         <- value date + BALANCE
 *   04-May-30 FAST PAYMENT DEMO-01 125.00     <- txn date + details + amount
 *   DEMO-TRANSFER-01 OTHER                   <- continuation
 *   SAMPLE CUSTOMER PTE. LTD.                <- counterparty (continuation)
 *   DEMO-TRANSFER-01 SGD 125                  <- continuation
 *   ...
 *   30-May-30 30-May-30 ADVICE ADV MONTHLY ACCOUNT FEE 5.00 120.00  <- combined
 *   Total ... Balance Carried Forward
 *
 * Rather than trust the jumbled Withdrawal/Deposit columns, DIRECTION and
 * AMOUNT are derived from the running BALANCE: balance up = deposit
 * (incoming), balance down = withdrawal (outgoing), amount = |delta|. Each
 * transaction contributes exactly one running balance and one description, in
 * order, so the two are zipped by index.
 *
 * PAYER/PAYEE + TYPE are left mostly to
 * guessType and to your own downstream logic, since what a given account is
 * used FOR (loan repayments, operating expenses, intra-company transfers...)
 * is specific to each business, not to DBS's statement format.
 *
 * Repeated page headers are excluded by their bank/table boundaries rather
 * than by hardcoding account-holder names. Transaction continuations within
 * the table are retained. Unrecognized extraction layouts may still need
 * caller-supplied noise rules and should always be validated before import.
 * -----------------------------------------------------------------------
 */

// DBS extraction can mix combined and split rows within one table.
const dateToken = '\\d{1,2}-[A-Za-z]{3}-\\d{2,4}';
const combined = new RegExp('^(' + dateToken + ')\\s+(' + dateToken + ')\\s+(.*)$');
const split = new RegExp('^(' + dateToken + ')\\s+(.*)$');
const ending = new RegExp('(?:^|\\s)' + balanceField + '$', 'i');
const broughtForward = new RegExp('Balance Brought Forward\\s+' + balanceField + '(?=\\s|$)', 'i');
function printedMovement(detail) {
  const printed = detail.match(ending);
  if (printed && !/^[\d,]+\.\d{2}$/.test(printed[1])) {
    throw new Error('Signed DBS movement in unsigned column.');
  }
  return printed;
}

const layouts = bankLayouts({
  id: 'combined-row',
  matches: line => combined.test(line),
  parse(line, parser, entries, balances) {
    const row = line.match(combined);
    if (!row) return false;
    const last = row[3].match(ending);
    const detail = last ? row[3].slice(0, last.index).trim() : row[3];
    const printed = printedMovement(detail);
    entries.push({
      date: parser._parseDate(row[1]),
      descTokens: [printed ? detail.slice(0, printed.index).trim() : detail],
      printedAmount: printed ? parser._toNumber(printed[1]) : null
    });
    if (last) balances.push(readBalance(last[1]));
    return true;
  }
}, {
  id: 'split-row',
  matches: line => split.test(line),
  parse(line, parser, entries, balances) {
    const [, date, body] = line.match(split);
    const rest = body.trim();
    if (parser._AMOUNT.test(rest)) {
      balances.push(readBalance(rest));
    } else {
      const printed = printedMovement(rest);
      entries.push({
        date: parser._parseDate(date),
        descTokens: [(printed ? rest.slice(0, printed.index) : rest).replace(/\s+/g, ' ').trim()],
        printedAmount: printed ? parser._toNumber(printed[1]) : null
      });
    }
    return true;
  }
});

export const ParserDbs = {

  layouts,
  VERSION: '1.2.0',
  BANK_NAME: 'DBS',

  _DATE: dateToken,   // "04-May-26" or "01-May-2026"
  _AMOUNT: balanceToken,

  detect: function (text) {
    return /DBS\s*Bank/i.test(text) && /Account Statement/i.test(text) && /Balance Brought Forward|Withdrawal\s+Deposit\s+Balance/i.test(text);
  },

  parse: function (text) {
    return this.parseSection(primarySection(text), text);
  },

  parseSection: function (section, text = section) {
    const accountNumber = this._extractAccountNumber(text);
    const period = this._extractStatementPeriod(text);
    for (const line of text.split('\n')) {
      if (!/^\d{1,2}-[a-z]{3}-\d{2,4}\s+to\s+/i.test(line.trim())) continue;
      const page = this._extractStatementPeriod(line);
      const id = this._extractAccountNumber(line);
      if (+page.start !== +period.start || +page.end !== +period.end || (id && id !== accountNumber)) {
        throw new Error('Inconsistent DBS page identity.');
      }
    }
    const res = this._extractTransactions(section);

    let closingBalance = null;
    for (let i = res.transactions.length - 1; i >= 0; i--) {
      if (res.transactions[i].balance !== null) { closingBalance = res.transactions[i].balance; break; }
    }

    const carried = section.match(closingField);
    if (carried) closingBalance = readBalance(carried[1]);

    // Opening balance fallback (if "Balance Brought Forward" wasn't captured):
    // derive from the first transaction's running balance.
    let openingBalance = res.openingBalance;
    if (openingBalance === null && res.transactions.length) {
      const t0 = res.transactions[0];
      if (t0.balance !== null) {
        openingBalance = t0.balance - (t0.incoming || 0) + (t0.outgoing || 0);
      }
    }

    const statement = {
      bank: this.BANK_NAME,
      accountNumber: accountNumber,
      statementPeriod: period,
      openingBalance: openingBalance,
      closingBalance: closingBalance,
      transactions: res.transactions
    };
    // Add only independently printed totals, never totals synthesized from
    // parsed transactions. Older extracts without this summary stay supported.
    const table = section.split(/Balance Carried Forward/i)[0];
    const totals = this._extractStatementTotals(table, text);
    if (totals !== null) statement.statementTotals = totals;
    // Tally check (see balanceCheck.js): does opening + sum(transactions)
    // equal closing, and does each row's own printed balance agree with the
    // running total? A false result almost always means a row was
    // mis-parsed or dropped -- check this before trusting the output.
    statement.balanceCheck = validateStatementBalance(statement);
    return statement;
  },

  // -----------------------------------------------------------------------

  _extractAccountNumber: function (text) {
    const m = text.match(/Account\s*No\.?\s*[:：]?\s*([\d\-]{6,})/i);
    return m ? m[1].replace(/\D/g, '') : null;
  },

  _extractStatementPeriod: function (text) {
    const d = '(\\d{1,2}-[A-Za-z]{3}-\\d{2,4})';
    const m = text.match(new RegExp(d + '\\s+to\\s+' + d, 'i'));
    if (!m) return { start: null, end: null };
    return { start: this._parseDate(m[1]), end: this._parseDate(m[2]) };
  },

  _parseDate: parseDate,


  // Footer / message / header furniture to drop entirely. Add your own
  // company name/address here if it repeats as page-header noise in your
  // statements (see the note at the top of this file).
  _NOISE: [
    /^DBS\s*Bank/i, /Marina Boulevard/i, /dbs\.com/i, /^Account Statement/i,
    /^Details Of Your DBS/i, /^Page\s*\d+\s*of\s*\d+/i,
    /^SINGAPORE\s+\d/i, /^#\d+-\d+/i, /^Currency\s*:/i,
    /Transaction\s*Details/i, /^Withdrawal/i, /Value\s*Date/i, /^Date\s+Balance/i,
    /^Messages For You/i, /Discontinuation of/i, /Corporate ATM/i, /Cessation of/i,
    /go\.dbs\.com/i, /DEPOSIT INSURANCE/i, /^PLEASE (CHECK|NOTIFY)/i,
    /ALL TRANSACTIONS DONE/i, /OVERDRAFT INTEREST/i, /AMOUNT OVERDRAWN/i,
    /OVERDRAFT AMOUNT/i, /CR BALANCES/i, /BusinessCare/i, /^For any queries/i,
    /^Continue on the next page/i, /^•/, /INTEREST COMPUTATION/i, /CLEARING DAY/i,
    /FOREIGN CURRENCY DEPOSITS/i, /SUPPLEMENTARY RETIREMENT/i
  ],

  // Strip mid-line footer text OCR appended to a transaction line.
  _stripInline: function (s) {
    return s.replace(/\s*Co\.\s*Reg\.\s*No\..*$/i, '')
            .replace(/\s*GST\s*Reg\s*No.*$/i, '');
  },

  /** Keep the transaction table; do not treat page furniture as a payee. */
  _cleanTransactionSection: function (text) {
    let header = true, finished = false;
    const date = new RegExp('^' + this._DATE + '\\s+');
    return String(text).split('\n').filter(function (raw) {
      const line = raw.trim();
      if (finished) return false;
      if (/^\d{1,2}-[a-z]{3}-\d{2,4}\s+to\s+\d{1,2}-[a-z]{3}-\d{2,4}(?:\s+Account\s+No[.:：]*\s*[\d-]+)?\s*$/i.test(line)) return false;
      if (/^Total(?:\s+[\d,]+\.\d{2}(?:\s|$)|\s*$)/i.test(line) || /\bBalance Carried Forward\b/i.test(line)) {
        finished = true;
        return false;
      }
      if (/^Continue on the next page|^DBS\s*Bank\b|^Account Statement\b|^Page\s*\d|^Details Of Your DBS\b|^Account\s*No\b|^Currency\s*:/i.test(line)) {
        header = true;
        return false;
      }
      if (/Balance Brought Forward/i.test(line) || date.test(line)) {
        header = false;
        return true;
      }
      // A complete repeated column heading also resumes a description that
      // wraps onto the next page before its next dated transaction.
      if (/Withdrawal\s+Deposit\s+Balance\s*$/i.test(line)) {
        header = false;
        return false;
      }
      return !header;
    }).join('\n');
  },

  /** Optional DBS gross withdrawal/deposit summary, in printed column order. */
  _extractStatementTotals: function (text, columnContext) {
    // Without the column heading the order cannot be proven. Keep supporting
    // older text-only extracts rather than guessing which total is the debit.
    // DBS may print the common table heading before "Currency: SGD".
    // Read column order from the original text, but amounts only from this section.
    if (!/\bWithdrawal\s+Deposit\b/i.test((columnContext || text).replace(/\s+/g, ' '))) return null;
    const rows = text.split('\n').map(function (line) { return line.trim(); })
      .filter(function (line) { return /^Total(?:\s+\d|\s*$)/i.test(line); });
    if (!rows.length) return null;
    const amount = '((?:\\d{1,3}(?:,\\d{3})+|\\d+)\\.\\d{2})';
    const pattern = new RegExp('^Total\\s+' + amount + '\\s+' + amount + '(?:\\s+No:)?$', 'i');
    const match = rows.length === 1 ? rows[0].match(pattern) : null;
    // A present but malformed/duplicated summary must fail validation.
    return match ? { debit: this._toNumber(match[1]), credit: this._toNumber(match[2]) }
      : { debit: null, credit: null };
  },

  _extractTransactions: function (sectionText) {
    sectionText = this._cleanTransactionSection(sectionText);
    const self = this;
    const lines = sectionText.split('\n').map(function (l) { return self._stripInline(l.trim()); })
      .filter(function (l) { return l.length > 0; })
      .filter(function (l) {
        for (let k = 0; k < self._NOISE.length; k++) { if (self._NOISE[k].test(l)) return false; }
        return true;
      });

    let openingBalance = null;
    const balances = [];   // running balance after each txn, in order
    const entries = [];    // { date, descTokens: [], printedAmount }, in order

    lines.forEach(function (line) {
      if (/Balance Brought Forward/i.test(line)) {
        const m = line.match(broughtForward);
        if (m && openingBalance === null) openingBalance = readBalance(m[1]);
        else if (openingBalance !== null && (!m || readBalance(m[1]) !==
            (balances.length ? balances[balances.length - 1] : openingBalance))) {
          throw new Error('DBS page opening does not match preceding balance.');
        }
        return;
      }
      if (layouts.parse(line, self, entries, balances)) return;

      // Continuation line -- append to the current transaction's description.
      if (entries.length) entries[entries.length - 1].descTokens.push(line);
    });

    const transactions = [];
    const n = Math.min(entries.length, balances.length);
    let prev = (openingBalance !== null) ? openingBalance : 0;
    for (let i = 0; i < n; i++) {
      const balance = balances[i];
      const delta = Math.round((balance - prev) * 100) / 100;
      const incoming = delta > 0;
      const amount = Math.abs(delta);
      const description = entries[i].descTokens.join(' ').replace(/\s+/g, ' ').trim();
      const transaction = {
        date: entries[i].date,
        description: description,
        outgoing: incoming ? null : amount,
        incoming: incoming ? amount : null,
        balance: balance,
        payerPayee: this._extractCounterparty(description),
        printedAmount: entries[i].printedAmount
      };
      if (amount === 0) {
        transaction.parseWarning = 'Zero-value financial transaction';
      } else if (entries[i].printedAmount !== null &&
                 Math.abs(entries[i].printedAmount - amount) >= 0.005) {
        transaction.parseWarning = 'Printed amount ' + entries[i].printedAmount.toFixed(2) +
          ' does not match running-balance movement ' + amount.toFixed(2);
      }
      transactions.push(transaction);
      prev = balance;
    }

    if (entries.length !== balances.length && transactions.length > 0) {
      transactions[transactions.length - 1].parseWarning =
        'Row/balance mismatch: ' + entries.length + ' detail rows vs ' + balances.length + ' balances';
    }

    return { openingBalance: openingBalance, transactions: transactions };
  },

  /**
   * DBS descriptions carry the counterparty as a standalone chunk (e.g.
   * "SOME COMPANY PTE. LTD."). Direction (payer vs payee) is left to your own
   * logic, so we only surface an obvious company name here.
   */
  _extractCounterparty: function (description) {
    const m = String(description || '').match(/\b([A-Z][A-Za-z0-9&.,'\- ]+?PTE\.?\s*LTD\.?)/);
    return m ? m[1].replace(/\s+/g, ' ').trim() : '';
  },

  _toNumber: toNumber,

  /**
   * Optional lightweight categorization hint, based purely on wording that
   * the bank itself prints (interest / fee lines) -- nothing account- or
   * business-specific. Everything else is left uncategorized ('') for
   * manual/your-own categorization: what a given DBS account is used for
   * (operating account, loan servicing, intra-company float, etc.) is a
   * business-specific fact this parser has no way to know, unlike the
   * ANEXT parser's interest/fee detection which is printed on the
   * statement itself.
   */
  guessType: function (transaction) {
    const desc = (transaction.description || '').toUpperCase();
    const incoming = transaction.incoming !== null;

    if (incoming && /INTEREST/.test(desc)) {
      transaction.payerPayee = this.BANK_NAME;
      return 'BANK INTEREST';
    }
    if (/(MONTHLY ACCOUNT FEE|ACCOUNT FEE|SERVICE CHARGE|SERVICE FEE|FALL BELOW FEE|ADMIN FEE|BANK CHARGE)/.test(desc)) {
      transaction.payerPayee = this.BANK_NAME;
      return 'BANK CHARGES';
    }
    return '';
  }
};

export default ParserDbs;

export const parseStatement = text => parseOne(ParserDbs, text);
export const parseStatements = (text, options) => parseMany(ParserDbs, text, options);

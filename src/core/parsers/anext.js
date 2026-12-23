import { balanceField, balanceToken, closingField, readBalance } from '../utils/balance.js';
import { bankLayouts } from '../layouts.js';
import { parseOne, parseMany } from '../parse.js';
import { validateStatementBalance } from '../balanceCheck.js';
import { parseDate, toNumber, primarySection } from '../utils/normalize.js';

/**
 * anext.js
 * -----------------------------------------------------------------------
 * Deterministic parser for ANEXT Bank Business "Account Statement" PDFs,
 * written against how GOOGLE DRIVE OCR actually renders the current (2026)
 * layout
 * -- which differs from the visual PDF:
 *
 *   - Short rows are inline and several may share one OCR line:
 *       "01 May 2026 Balance Brought Forward 1,711.90 01 May 2026
 *        Interest Earned - 0.04 1,711.94 01 May 2026 Interest Earned ..."
 *   - Long rows (FAST/GIRO transfers) put their date+description on their
 *     own line WITHOUT amounts, and the amounts for that whole block are
 *     collected onto a following line, in transaction order:
 *       "01 May 2026 Incoming FAST Transfer From X (Account Ending 5907)"
 *       "01 May 2026 Outgoing FAST Transfer to Y (Account Ending 2001)"
 *       "- 9,750.00 11,462.06 2,610.30 - 8,851.76 ..."
 *
 * Because OCR preserves transaction order in BOTH the description stream and
 * the amount stream, we collect the two as ordered lists and zip them:
 * transaction i = (i-th date+description) + (i-th [Debit, Credit, Balance]).
 *
 * Other facts:
 *   - Dates: "DD Mon YYYY" (legacy "DD-MON-YYYY" also parsed).
 *   - Debit = money out, Credit = money in; unused column prints "-".
 *   - "Balance Brought Forward" = opening; each currency has a "Total" row.
 *   - PAYER/PAYEE is embedded as "... From/to <name> (Account Ending ####)".
 *
 */

// A page header can put the holder and period on one visual line. Strip
// the complete header before collecting descriptions or legacy date tokens.
const periodHeader = /\b(?:Statement\s+)?Period\s*[:\uFF1A]?\s*\d{1,2}[\s-]+[a-z]{3,9}[\s-]+\d{4}\s+to\s+\d{1,2}[\s-]+[a-z]{3,9}[\s-]+\d{4}\s*$/i;

function withoutPeriodHeaders(section, fullText) {
  const lines = section.split(/\r?\n/);
  const result = [];
  const pages = fullText.split(/\r?\n/);
  const first = pages.findIndex(line => periodHeader.test(line));
  if (first < 0) return section;
  const prefix = pages[first].replace(periodHeader, '').trim();
  const preceding = pages[first - 1]?.trim();
  const holder = prefix || (/\b(?:pte\.?\s*ltd\.?|limited|llp)$/i.test(preceding) ? preceding : '');
  for (const line of lines) {
    if (!periodHeader.test(line)) {
      result.push(line);
      continue;
    }
    if (/^\s*\d{1,2}[\s-]+[a-z]{3,9}[\s-]+\d{4}/i.test(line)) {
      // Some PDF readers join the last row and the next page header.
      const body = line.replace(periodHeader, '').trimEnd();
      result.push(holder && body.endsWith(' ' + holder) ? body.slice(0, -holder.length).trimEnd() : line);
      continue;
    }
    // A wrapped holder must match the known header. Keep unrelated payees.
    if (holder && !line.replace(periodHeader, '').trim() && result[result.length - 1]?.trim() === holder) {
      result.pop();
    }
  }
  return result.join('\n');
}

const openingField = new RegExp('Opening Balance\\s+' + balanceField + '(?=\\s|$)', 'i');
const broughtForward = new RegExp('Balance Brought Forward\\s+' + balanceField + '(?=\\s|$)', 'i');
const amountToken = { test: value => value === '-' || balanceToken.test(value) };

function movement(value) {
  if (!value || value === '-') return null;
  if (!/^[\d,]+\.\d{2}$/.test(value)) throw new Error('Invalid ANEXT movement.');
  return toNumber(value);
}

const layouts = bankLayouts({
  id: 'daily-balance',
  matches: section => /Account Summary|Daily\s+Balance|Total Debit|Total Credit/i.test(section),
  parse: (section, parser) => parser._extractNewFormat(section)
}, {
  id: 'running-balance',
  matches: section => /Opening Balance|Balance Brought Forward|Debit\s+Credit\s+Balance\b/i.test(section) ||
    /(?:-|\d[\d,]*\.\d{2})\s+(?:-|\d[\d,]*\.\d{2})\s+\d[\d,]*\.\d{2}\s*$/m.test(section),
  parse(section, parser) {
    const result = parser._extractTransactions(section);
    for (let i = result.transactions.length - 1; i >= 0; i--) {
      if (result.transactions[i].balance !== null) {
        result.closingBalance = result.transactions[i].balance;
        break;
      }
    }
    return result;
  }
});

export const ParserAnext = {

  layouts,
  VERSION: '1.1.0',
  BANK_NAME: 'ANEXT',

  _DATE: '\\d{1,2}[\\s-]+[A-Za-z]{3,9}[\\s-]+\\d{4}', // "01 May 2026"
  _AMOUNT: amountToken,

  detect: function (text) {
    return /ANEXT/i.test(text) && /Account Statement/i.test(text) && /Balance Brought Forward|Account Summary|Daily\s+Balance|Opening Balance/i.test(text);
  },

  parse: function (text) {
    return this.parseSection(primarySection(text), text);
  },

  parseSection: function (section, text = section) {
    const accountNumber = this._extractAccountNumber(text);
    const period = this._extractStatementPeriod(text);
    section = withoutPeriodHeaders(section, text)
      .replace(/(\d\.\d{2})[ \t]+DR(?=[ \t]*\r?$)/gim, '$1DR');

    const res = layouts.parse(section, this);
    let closingBalance = res.closingBalance ?? null;

    const carried = section.match(closingField);
    if (carried) closingBalance = readBalance(carried[1]);

    // Opening fallback (old layout): if "Balance Brought Forward" wasn't
    // captured, derive it from the first transaction's running balance. The
    // new layout reads Opening Balance directly from the summary.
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
      transactions: res.transactions,
      statementTotals: res.statementTotals || null
    };
    // Tally check (see balanceCheck.js): does opening + sum(transactions)
    // equal closing, and does each row's own printed balance agree with the
    // running total? A false result almost always means a row was
    // mis-parsed or dropped -- check this before trusting the output.
    statement.balanceCheck = validateStatementBalance(statement);
    return statement;
  },

  /**
   * Extractor for the NEW ANEXT layout (Account Summary + Daily Balance).
   *   - Opening & Closing come from the Account Summary (authoritative).
   *   - Each transaction shows only Debit + Credit (one is "-"); balances are
   *     daily and belong to the last transaction of the date.
   *   - OCR puts each transaction's amounts on their OWN line; for grouped
   *     transfers the descriptions come first, then one amount line each, then
   *     a lone daily-balance line. So we pair descriptions (in order) with the
   *     amount lines that contain a "-" (a lone number line = daily balance).
   * Validation later reconciles opening + Σ(credit-debit) against closing.
   */
  _extractNewFormat: function (sectionText) {
    const self = this;
    const AMT = amountToken;
    const dateHead = new RegExp('^(' + this._DATE + ')\\s+(.*)$');

    let openingBalance = null, closingBalance = null;
    const statementTotals = { debit: null, credit: null, interest: null };
    const om = sectionText.match(openingField);
    if (om) openingBalance = readBalance(om[1]);
    const cm = sectionText.match(closingField);
    if (cm) closingBalance = readBalance(cm[1]);
    const dm = sectionText.match(/Total Debit\s+([\d,]+\.\d{2})/i);
    if (dm) statementTotals.debit = this._toNumber(dm[1]);
    const crm = sectionText.match(/Total Credit\s+([\d,]+\.\d{2})/i);
    if (crm) statementTotals.credit = this._toNumber(crm[1]);
    const im = sectionText.match(/of which Interest Earned\s+([\d,]+\.\d{2})/i);
    if (im) statementTotals.interest = this._toNumber(im[1]);

    const drop = [
      /^Account Summary/i, /Opening Balance/i, /Closing Balance/i,
      /Total Debit/i, /Total Credit/i, /of which Interest Earned/i,
      /^Date\s+Description/i, /ANEXT Business Account/i, /^Account No/i,
      /^Period\b/i, /Issue Date/i
    ];
    const lines = sectionText.split('\n').map(function (l) { return l.trim(); })
      .filter(function (l) { return l.length > 0; })
      .filter(function (l) {
        for (let k = 0; k < self._NOISE.length; k++) { if (self._NOISE[k].test(l)) return false; }
        for (let k = 0; k < drop.length; k++) { if (drop[k].test(l)) return false; }
        return true;
      });

    const transactions = [];
    const pending = []; // transactions whose amounts appear on a later line
    const daily = new Map();
    let lastPaired = null;

    // A daily balance may share the amount line or follow it on its own.
    // Keep the printed figure even when it disagrees with the running total.
    function recordBalance(tx, value) {
      if (!tx || value === '-' || value == null) return;
      const key = tx.date?.getTime();
      const amount = readBalance(value);
      if (daily.has(key) && daily.get(key) !== amount) tx.conflict = true;
      daily.set(key, amount);
    }

    function pair(tx, tokens) {
      if (!tx) return;
      tx.amounts = tokens;
      lastPaired = tx;
      recordBalance(tx, tokens[2]);
    }

    lines.forEach(function (line) {
      const m = line.match(dateHead);
      if (m) {
        const toks = m[2].trim().split(/\s+/);
        const trailing = [];
        while (toks.length && AMT.test(toks[toks.length - 1])) trailing.unshift(toks.pop());
        const t = {
          date: self._parseAnextDate(m[1]),
          description: toks.join(' ').trim(),
          amounts: null
        };
        transactions.push(t);
        if (trailing.includes('-')) pair(t, trailing);
        else {
          pending.push(t);
          if (trailing.length === 1) recordBalance(t, trailing[0]);
        }
        return;
      }
      const toks = line.split(/\s+/).filter(function (x) { return x.length; });
      const allAmt = toks.length > 0 && toks.every(function (x) { return AMT.test(x); });
      if (allAmt && toks.indexOf('-') !== -1) {
        pair(pending.shift(), toks);
      } else if (allAmt) {
        if (toks.length === 1) recordBalance(lastPaired, toks[0]);
      } else if (transactions.length) {
        transactions[transactions.length - 1].description += ' ' + line; // desc continuation
      }
    });

    const out = transactions.map(function (t, index) {
      const a = t.amounts || [];
      const debit = a[0], credit = a[1];
      const desc = t.description;
      const day = t.date?.getTime();
      const lastOfDay = day !== transactions[index + 1]?.date?.getTime();
      return {
        date: t.date,
        description: desc,
        outgoing: movement(debit),
        incoming: movement(credit),
        balance: lastOfDay ? daily.get(day) ?? null : null,
        ...(t.conflict ? { parseWarning: 'Conflicting daily balances' } : {}),
        payerPayee: self._extractCounterparty(desc)
      };
    });

    return {
      openingBalance: openingBalance,
      closingBalance: closingBalance,
      statementTotals: statementTotals,
      transactions: out
    };
  },

  // -----------------------------------------------------------------------

  _extractAccountNumber: function (text) {
    const m = text.match(/Account\s*(?:No|Number)\.?\s*[:：]?\s*([0-9]{5,})/i);
    return m ? m[1] : null;
  },

  _extractStatementPeriod: function (text) {
    const d = '(\\d{1,2}[\\s-][A-Za-z]{3,9}[\\s-]\\d{4})';
    const m = text.match(new RegExp('(?:Statement\\s+)?Period\\s*[:：]?\\s*' + d + '\\s*to\\s*' + d, 'i'));
    if (!m) return { start: null, end: null };
    return { start: this._parseAnextDate(m[1]), end: this._parseAnextDate(m[2]) };
  },

  _parseAnextDate: parseDate,


  // Header/footer/page-furniture lines to drop before parsing. These carry
  // no transaction data and would otherwise inject junk into descriptions.
  _NOISE: [
    /^Account Statement/i, /^Account\s*No/i,
    /^(Statement\s+)?Period/i, /Issue Date/i,
    /^SGD$/i, /^USD$/i, /^CNH$/i, /^EUR$/i,
    /ANEXT\.com/i, /ANEXT Bank Pte/i, /^Page\s*\d/i, /^\d+\s*\/\s*\d+$/,
    /subsidiary of Ant Group/i, /Co\.\s*Reg/i, /Incorporated in Singapore/i,
    /^Important Notes/i, /^Please examine/i, /^For more information/i, /^©/, /^Bringing about/i
  ],

  _extractTransactions: function (sectionText) {
    const self = this;

    const lines = sectionText.split('\n').map(function (l) { return l.trim(); })
      .filter(function (l) { return l.length > 0; })
      .filter(function (l) {
        for (let k = 0; k < self._NOISE.length; k++) { if (self._NOISE[k].test(l)) return false; }
        return true;
      });

    let s = ' ' + lines.join(' ') + ' ';
    // Transaction-table header -- old ("... Balance") and new ("... Daily Balance").
    s = s.replace(/Date\s+Description\s+Debit\s+Credit\s+(Daily\s+)?Balance/gi, ' ');

    // Opening balance: the NEW layout labels it "Opening Balance"; the older
    // one "Balance Brought Forward". Take the first match of either.
    let openingBalance = null;
    const om = s.match(openingField) ||
               s.match(broughtForward);
    if (om) openingBalance = readBalance(om[1]);

    // Strip the NEW "Account Summary" block + all balance markers so their
    // figures (opening / closing / total debit / total credit / interest) can
    // never leak into the transaction amount stream.
    s = s.replace(new RegExp('Balance Carried Forward\\s+' + balanceField, 'gi'), ' ');
    s = s.replace(/Account Summary/gi, ' ');
    s = s.replace(/of which Interest Earned\s+[\d,]+\.\d{2}/gi, ' ');
    s = s.replace(new RegExp('Opening Balance\\s+' + balanceField, 'gi'), ' ');
    s = s.replace(new RegExp('Closing Balance\\s+' + balanceField, 'gi'), ' ');
    s = s.replace(/Total Debit\s+[\d,]+\.\d{2}/gi, ' ');
    s = s.replace(/Total Credit\s+[\d,]+\.\d{2}/gi, ' ');
    s = s.replace(new RegExp('(' + this._DATE + '\\s+)?Balance Brought Forward\\s+' + balanceField, 'gi'), ' ');

    // Strip per-currency "Total" rows (old layout).
    s = s.replace(/Total\s+[\d,]+\.\d{2}/gi, ' ');

    // Ordered descriptions: split on date markers (chunk[i+1] follows date[i]).
    const dates = s.match(new RegExp(this._DATE, 'g')) || [];
    const chunks = s.split(new RegExp(this._DATE));

    // Ordered amount triples [Debit, Credit, Balance].
    const amtTokens = s.split(/\s+/).filter(function (t) { return self._AMOUNT.test(t); });
    const triples = [];
    for (let i = 0; i + 3 <= amtTokens.length; i += 3) {
      triples.push([amtTokens[i], amtTokens[i + 1], amtTokens[i + 2]]);
    }

    const n = Math.min(dates.length, triples.length);
    const transactions = [];
    for (let i = 0; i < n; i++) {
      const date = this._parseAnextDate(dates[i].trim());
      const desc = (chunks[i + 1] || '').split(/\s+/)
        .filter(function (t) { return t.length > 0 && !self._AMOUNT.test(t); })
        .join(' ').trim();
      const debit = triples[i][0], credit = triples[i][1], balance = triples[i][2];

      transactions.push({
        date: date,
        description: desc,
        outgoing: movement(debit),
        incoming: movement(credit),
        balance: balance === '-' ? null : readBalance(balance),
        payerPayee: this._extractCounterparty(desc)
      });
    }

    // If the two streams didn't line up 1:1, flag it so balance validation
    // surfaces the file rather than silently dropping rows.
    if (dates.length !== triples.length && transactions.length > 0) {
      transactions[transactions.length - 1].parseWarning =
        'Row/amount mismatch: ' + dates.length + ' dated rows vs ' + triples.length + ' amount triples';
    }

    return { openingBalance: openingBalance, transactions: transactions };
  },

  /**
   * Pulls the real counterparty from "... From/to <name> (Account Ending ####)".
   * Returns '' for interest/fee/loan lines that have no From/to party.
   */
  _extractCounterparty: function (description) {
    const m = String(description || '').match(/\b(?:From|To)\s+(.+?)\s*(?:\(Account Ending|\(A\/C|\(Account No|$)/i);
    if (!m) return '';
    return m[1].replace(/\s+/g, ' ').trim();
  },

  _toNumber: toNumber,

  /**
   * Optional lightweight categorization hint, based purely on wording that
   * the bank itself prints (interest / fee lines) -- nothing account- or
   * business-specific. Leaves everything else uncategorized ('') since that
   * genuinely depends on what the transaction is for, which only the account
   * holder knows. Feel free to ignore transaction.type entirely and build
   * your own categorization on top of the parsed fields instead.
   */
  guessType: function (transaction) {
    const desc = (transaction.description || '').toUpperCase();
    if (transaction.incoming !== null && desc.indexOf('INTEREST EARNED') !== -1) {
      transaction.payerPayee = this.BANK_NAME;
      return 'BANK INTEREST';
    }
    if (/(MONTHLY ACCOUNT FEE|ACCOUNT FEE|SERVICE CHARGE|SERVICE FEE|FALL BELOW FEE|ADMIN FEE|MONTHLY FEE|BANK CHARGE)/.test(desc)) {
      transaction.payerPayee = this.BANK_NAME;
      return 'BANK CHARGES';
    }
    return '';
  }
};

export default ParserAnext;

export const parseStatement = text => parseOne(ParserAnext, text);
export const parseStatements = (text, options) => parseMany(ParserAnext, text, options);

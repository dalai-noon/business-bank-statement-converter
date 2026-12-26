/*! fflate
MIT License

Copyright (c) 2026 Arjun Barrett

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.*/
var BankStatementParser = (() => {
  var __defProp = Object.defineProperty;
  var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
  var __getOwnPropNames = Object.getOwnPropertyNames;
  var __hasOwnProp = Object.prototype.hasOwnProperty;
  var __defNormalProp = (obj, key, value) => key in obj ? __defProp(obj, key, { enumerable: true, configurable: true, writable: true, value }) : obj[key] = value;
  var __export = (target, all) => {
    for (var name in all)
      __defProp(target, name, { get: all[name], enumerable: true });
  };
  var __copyProps = (to, from, except, desc) => {
    if (from && typeof from === "object" || typeof from === "function") {
      for (let key of __getOwnPropNames(from))
        if (!__hasOwnProp.call(to, key) && key !== except)
          __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
    }
    return to;
  };
  var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);
  var __publicField = (obj, key, value) => __defNormalProp(obj, typeof key !== "symbol" ? key + "" : key, value);

  // <stdin>
  var stdin_exports = {};
  __export(stdin_exports, {
    ParserAnext: () => ParserAnext,
    ParserDbs: () => ParserDbs,
    ParserOcbc: () => ParserOcbc,
    ParserUob: () => ParserUob,
    accountSuffix: () => accountSuffix,
    assertStatementReadyForImport: () => assertStatementReadyForImport,
    checkStatementContinuity: () => checkStatementContinuity,
    createScanReader: () => createScanReader,
    downloadCSV: () => downloadCSV,
    downloadName: () => downloadName,
    downloadWorkbook: () => downloadWorkbook,
    extractPdfText: () => extractPdfText,
    formatMoney: () => formatMoney,
    pageText: () => pageText,
    parseStatement: () => parseStatement,
    parseStatements: () => parseStatements,
    pickParser: () => pickParser,
    planBatch: () => planBatch,
    prepareFixtureText: () => prepareFixtureText,
    previewData: () => previewData,
    registerParser: () => registerParser,
    splitCurrencySections: () => splitCurrencySections,
    toCSV: () => toCSV,
    toRows: () => toRows,
    validateStatementBalance: () => validateStatementBalance
  });

  // src/core/utils/balance.js
  var magnitude = "(?:\\d{1,3}(?:,\\d{3})+|\\d+)\\.\\d{2}";
  var balanceField = "((?:[-\\u2212]" + magnitude + "|\\(" + magnitude + "\\)|" + magnitude + "(?:[ \\t]*DR|-)?))";
  var balanceToken = new RegExp("^" + balanceField + "$", "i");
  var closingField = new RegExp("(?:Balance Carried Forward|Closing Balance)\\s+" + balanceField + "(?=\\s|$)", "i");
  function readBalance(value) {
    if (!balanceToken.test(value)) throw new Error("Invalid balance format.");
    const negative = /^[-\u2212(]|(?:DR|-)$/i.test(value);
    const number = Number(value.replace(/[^\d.]/g, ""));
    if (!Number.isFinite(number)) throw new Error("Invalid balance amount.");
    return negative && number ? -number : number;
  }

  // src/core/layouts.js
  function bankLayouts(current, ...alternatives) {
    const handlers = [current, ...alternatives];
    if (new Set(handlers.map((h) => h.id)).size !== handlers.length) {
      throw new Error("Duplicate layout identifier.");
    }
    handlers.forEach(Object.freeze);
    function select(input) {
      if (!alternatives.length || current.matches(input)) return current;
      const matches = alternatives.filter((h) => h.matches(input));
      if (matches.length > 1) throw new Error("Ambiguous bank statement layout.");
      return matches[0] || current;
    }
    return Object.freeze({
      current: current.id,
      ids: Object.freeze(handlers.map((h) => h.id)),
      identify: (input) => select(input).id,
      parse(input, ...args) {
        return select(input).parse(input, ...args);
      }
    });
  }
  function tableLayouts(id, heading3, normalize, ...legacy) {
    const router = bankLayouts({
      id,
      matches: (input) => input.standard && !input.changed,
      parse: (input, parser) => parser._parseTable(input.standard ? input.text : input.normalized)
    }, {
      id: id + "-compact",
      matches: (input) => input.standard && input.changed,
      parse: (input, parser) => parser._parseTable(input.normalized)
    }, ...legacy);
    function prepare(text) {
      const normalized = normalize(text);
      const standard = normalized.split(/\r?\n/).some((line) => heading3.test(line.trim().replace(/\s+/g, " ")));
      return { text, normalized, standard, changed: normalized.toLowerCase() !== text.toLowerCase() };
    }
    return Object.freeze({
      ...router,
      identify: (text) => router.identify(prepare(text)),
      parse: (text, parser) => router.parse(prepare(text), parser)
    });
  }

  // src/core/balanceCheck.js
  function validateStatementBalance(statement, tolerance) {
    var _a2;
    const tol = tolerance === void 0 ? 5e-3 : tolerance;
    const txns = statement.transactions || [];
    if (statement.openingBalance === null || statement.openingBalance === void 0 || statement.closingBalance === null || statement.closingBalance === void 0) {
      return {
        passed: false,
        reason: "Could not determine opening or closing balance from statement text.",
        expectedClosing: statement.closingBalance,
        calculatedClosing: null,
        variance: null
      };
    }
    const verifiedIdle = statement.bank === "UOB" && statement.noActivity === true && ((_a2 = statement.statementTotals) == null ? void 0 : _a2.debit) === 0 && statement.statementTotals.credit === 0 && statement.openingBalance === statement.closingBalance;
    if (!txns.length && !verifiedIdle) {
      return {
        passed: false,
        reason: "No transactions were parsed.",
        expectedClosing: statement.closingBalance,
        calculatedClosing: statement.openingBalance,
        variance: null
      };
    }
    let running = statement.openingBalance;
    let breakRow = null;
    let warningRow = null;
    let zeroAmountRow = null;
    let totalDebit = 0;
    let totalCredit = 0;
    let totalInterest = 0;
    txns.forEach(function(t, i2) {
      const incoming = Number(t.incoming || 0);
      const outgoing = Number(t.outgoing || 0);
      if (zeroAmountRow === null && incoming === 0 && outgoing === 0) zeroAmountRow = i2 + 1;
      totalDebit += outgoing;
      totalCredit += incoming;
      if (/INTEREST\s+EARNED/i.test(String(t.description || ""))) totalInterest += incoming;
      running = Math.round((running + incoming - outgoing) * 100) / 100;
      if (warningRow === null && t.parseWarning) warningRow = i2 + 1;
      if (t.balance !== null && t.balance !== void 0) {
        if (breakRow === null && Math.abs(t.balance - running) > tol) breakRow = i2 + 1;
      }
    });
    const calculatedClosing = Math.round(running * 100) / 100;
    const variance = Math.round((calculatedClosing - statement.closingBalance) * 100) / 100;
    const totals3 = statement.statementTotals;
    let totalsReason = "";
    if (totals3) {
      const hasInterest = Object.prototype.hasOwnProperty.call(totals3, "interest");
      const validTotal = (value) => typeof value === "number" && Number.isFinite(value) && value >= 0;
      if (!validTotal(totals3.debit) || !validTotal(totals3.credit) || hasInterest && !validTotal(totals3.interest)) {
        totalsReason = "Could not determine all statement summary totals.";
      } else if (Math.abs(totalDebit - totals3.debit) >= tol) {
        totalsReason = "Parsed debit total does not match statement Total Debit.";
      } else if (Math.abs(totalCredit - totals3.credit) >= tol) {
        totalsReason = "Parsed credit total does not match statement Total Credit.";
      } else if (hasInterest && Math.abs(totalInterest - totals3.interest) >= tol) {
        totalsReason = "Parsed interest total does not match statement Interest Earned.";
      }
    }
    const reason = zeroAmountRow !== null ? "Zero-value transaction at transaction " + zeroAmountRow : warningRow !== null ? "Parse warning at transaction " + warningRow : breakRow !== null ? "Running balance breaks at transaction " + breakRow : totalsReason || (Math.abs(variance) >= tol ? "Calculated closing balance does not match statement closing balance." : "");
    const passed = reason === "";
    return {
      passed,
      reason,
      expectedClosing: statement.closingBalance,
      calculatedClosing,
      variance,
      parsedTotals: {
        debit: Math.round(totalDebit * 100) / 100,
        credit: Math.round(totalCredit * 100) / 100,
        interest: Math.round(totalInterest * 100) / 100
      }
    };
  }
  function checkStatementContinuity(statement, previousClosingBalance, tolerance) {
    const tol = tolerance === void 0 ? 5e-3 : tolerance;
    const thisOpening = statement.openingBalance;
    if (previousClosingBalance === null || previousClosingBalance === void 0) {
      return { ok: true, reason: "", thisOpening, previousClosing: null, gap: null };
    }
    if (thisOpening === null || thisOpening === void 0) {
      return {
        ok: false,
        reason: "Cannot verify continuity because this statement opening balance is missing.",
        thisOpening: null,
        previousClosing: previousClosingBalance,
        gap: null
      };
    }
    const gap = Math.round((Number(thisOpening) - Number(previousClosingBalance)) * 100) / 100;
    const ok = Math.abs(gap) <= tol;
    return {
      ok,
      reason: ok ? "" : "This statement opens at " + Number(thisOpening).toFixed(2) + " but the last recorded closing balance was " + Number(previousClosingBalance).toFixed(2) + " (gap " + gap.toFixed(2) + "). A month may be missing between them, or this is the wrong account/period.",
      thisOpening,
      previousClosing: previousClosingBalance,
      gap
    };
  }
  function assertStatementReadyForImport(statement, previousClosingBalance, tolerance) {
    const balance = validateStatementBalance(statement, tolerance);
    if (!balance.passed) throw new Error("Statement validation failed: " + balance.reason);
    const continuity = checkStatementContinuity(statement, previousClosingBalance, tolerance);
    if (!continuity.ok) throw new Error("Statement continuity failed: " + continuity.reason);
    return { balanceCheck: balance, continuityCheck: continuity };
  }

  // src/core/utils/normalize.js
  var months = "JAN FEB MAR APR MAY JUN JUL AUG SEP OCT NOV DEC".split(" ");
  function parseDate(input) {
    let [day, month2, year] = input.trim().split(/[-\s/]+/);
    if (day.length === 4) [day, year] = [year, day];
    const index = /^\d+$/.test(month2) ? Number(month2) - 1 : months.indexOf(month2.slice(0, 3).toUpperCase());
    if (index < 0) return null;
    return new Date(Number(year) + (year.length === 2 ? 2e3 : 0), index, Number(day));
  }
  function toNumber(input) {
    const value = parseFloat(String(input).replace(/,/g, ""));
    return Number.isFinite(value) ? value : null;
  }
  function dayKey(date) {
    if (!(date instanceof Date)) return date != null ? date : "";
    const pad = (n) => String(n).padStart(2, "0");
    return [date.getFullYear(), pad(date.getMonth() + 1), pad(date.getDate())].join("-");
  }
  var codes = new Set("AED AFN ALL AMD ANG AOA ARS AUD AWG AZN BAM BBD BDT BGN BHD BIF BMD BND BOB BRL BSD BTN BWP BYN BZD CAD CDF CHF CLP CNH CNY COP CRC CUP CVE CZK DJF DKK DOP DZD EGP ERN ETB EUR FJD FKP GBP GEL GHS GIP GMD GNF GTQ GYD HKD HNL HTG HUF IDR ILS INR IQD IRR ISK JMD JOD JPY KES KGS KHR KMF KPW KRW KWD KYD KZT LAK LBP LKR LRD LSL LYD MAD MDL MGA MKD MMK MNT MOP MRU MUR MVR MWK MXN MYR MZN NAD NGN NIO NOK NPR NZD OMR PAB PEN PGK PHP PKR PLN PYG QAR RMB RON RSD RUB RWF SAR SBD SCR SDG SEK SGD SHP SLE SOS SRD SSP STN SYP SZL THB TJS TMT TND TOP TRY TTD TWD TZS UAH UGX USD UYU UZS VES VND VUV WST XAF XCD XOF XPF YER ZAR ZMW ZWG".split(" "));
  function splitCurrencySections(text) {
    const sections = /* @__PURE__ */ new Map();
    let lines;
    for (const line of text.split(/\r\n?|\n/)) {
      const header = line.trim().match(/^(?:(?:Account\s+)?(Currency)\s*[:=?]?\s*)?([a-z]{3})$/i);
      const currency = header == null ? void 0 : header[2].toUpperCase();
      if (header && (header[1] || codes.has(currency))) {
        lines = sections.get(currency) || [];
        sections.set(currency, lines);
      } else if (lines) lines.push(line);
    }
    if (!sections.size) return [{ currency: "SGD", text: text.replace(/\r\n?/g, "\n") }];
    return Array.from(sections, ([currency, body]) => ({ currency, text: body.join("\n") }));
  }
  function primarySection(text) {
    const sections = splitCurrencySections(text);
    return (sections.find((s) => s.currency === "SGD") || sections[0]).text;
  }
  function transactionId(statement, row, index) {
    const idBalance = statement.bank === "ANEXT" && statement.statementTotals ? null : row.balance;
    const key = JSON.stringify([
      statement.bank,
      statement.accountNumber,
      statement.currency,
      dayKey(row.date),
      row.outgoing,
      row.incoming,
      idBalance,
      index
    ]);
    let a = 2166136261, b = 5381;
    for (let i2 = 0; i2 < key.length; i2++) {
      a = Math.imul(a ^ key.charCodeAt(i2), 16777619);
      b = Math.imul(b, 33) ^ key.charCodeAt(i2);
    }
    return [a, b].map((n) => (n >>> 0).toString(16).padStart(8, "0")).join("");
  }
  function headingNormalizer(labels) {
    const patterns = labels.map((label) => {
      const letters = label.replace(/ /g, "").split("").join("[ \\t\\u00a0\\u200b]*");
      return [new RegExp("^[ \\t]*" + letters + "(?=\\s|\\d|[.:]|$)", "gim"), label];
    });
    return (text) => {
      for (const [pattern, label] of patterns) text = text.replace(pattern, label);
      return text;
    };
  }
  function compactHeading(text) {
    return text.replace(/[\s\u200b\u00ad\ufeff]+/g, "").toLowerCase();
  }

  // src/core/parse.js
  function parseMany(parser, text, { includeZeroBalances = false } = {}) {
    var _a2, _b2;
    const sections = (_b2 = (_a2 = parser.splitCurrencySections) == null ? void 0 : _a2.call(parser, text)) != null ? _b2 : splitCurrencySections(text);
    const results = [];
    for (const section of sections) {
      const statement = parser.parseSection ? parser.parseSection(section.text, text, section.currency) : parser.parse(section.text);
      statement.parserVersion = parser.VERSION;
      statement.currency = section.currency;
      const counts = /* @__PURE__ */ new Map();
      for (const row of statement.transactions) {
        const date = dayKey(row.date);
        const index = counts.get(date) || 0;
        row.txId = transactionId(statement, row, index);
        counts.set(date, index + 1);
      }
      statement.balanceCheck = validateStatementBalance(statement);
      if (!includeZeroBalances && statement.bank !== "UOB" && !statement.transactions.length && statement.openingBalance === 0 && statement.closingBalance === 0) continue;
      results.push(statement);
    }
    return results;
  }
  function parseOne(parser, text) {
    const statements = parseMany(parser, text, { includeZeroBalances: true });
    return statements.find((s) => s.currency === "SGD") || statements[0];
  }

  // src/core/parsers/anext.js
  var periodHeader = /\b(?:Statement\s+)?Period\s*[:\uFF1A]?\s*\d{1,2}[\s-]+[a-z]{3,9}[\s-]+\d{4}\s+to\s+\d{1,2}[\s-]+[a-z]{3,9}[\s-]+\d{4}\s*$/i;
  function withoutPeriodHeaders(section, fullText) {
    var _a2, _b2;
    const lines = section.split(/\r?\n/);
    const result = [];
    const pages = fullText.split(/\r?\n/);
    const first = pages.findIndex((line) => periodHeader.test(line));
    if (first < 0) return section;
    const prefix = pages[first].replace(periodHeader, "").trim();
    const preceding = (_a2 = pages[first - 1]) == null ? void 0 : _a2.trim();
    const holder = prefix || (/\b(?:pte\.?\s*ltd\.?|limited|llp)$/i.test(preceding) ? preceding : "");
    for (const line of lines) {
      if (!periodHeader.test(line)) {
        result.push(line);
        continue;
      }
      if (/^\s*\d{1,2}[\s-]+[a-z]{3,9}[\s-]+\d{4}/i.test(line)) {
        const body = line.replace(periodHeader, "").trimEnd();
        result.push(holder && body.endsWith(" " + holder) ? body.slice(0, -holder.length).trimEnd() : line);
        continue;
      }
      if (holder && !line.replace(periodHeader, "").trim() && ((_b2 = result[result.length - 1]) == null ? void 0 : _b2.trim()) === holder) {
        result.pop();
      }
    }
    return result.join("\n");
  }
  var openingField = new RegExp("Opening Balance\\s+" + balanceField + "(?=\\s|$)", "i");
  var broughtForward = new RegExp("Balance Brought Forward\\s+" + balanceField + "(?=\\s|$)", "i");
  var amountToken = { test: (value) => value === "-" || balanceToken.test(value) };
  function movement(value) {
    if (!value || value === "-") return null;
    if (!/^[\d,]+\.\d{2}$/.test(value)) throw new Error("Invalid ANEXT movement.");
    return toNumber(value);
  }
  var layouts = bankLayouts({
    id: "daily-balance",
    matches: (section) => /Account Summary|Daily\s+Balance|Total Debit|Total Credit/i.test(section),
    parse: (section, parser) => parser._extractNewFormat(section)
  }, {
    id: "running-balance",
    matches: (section) => /Opening Balance|Balance Brought Forward|Debit\s+Credit\s+Balance\b/i.test(section) || /(?:-|\d[\d,]*\.\d{2})\s+(?:-|\d[\d,]*\.\d{2})\s+\d[\d,]*\.\d{2}\s*$/m.test(section),
    parse(section, parser) {
      const result = parser._extractTransactions(section);
      for (let i2 = result.transactions.length - 1; i2 >= 0; i2--) {
        if (result.transactions[i2].balance !== null) {
          result.closingBalance = result.transactions[i2].balance;
          break;
        }
      }
      return result;
    }
  });
  var ParserAnext = {
    layouts,
    VERSION: "1.1.0",
    BANK_NAME: "ANEXT",
    _DATE: "\\d{1,2}[\\s-]+[A-Za-z]{3,9}[\\s-]+\\d{4}",
    // "01 May 2026"
    _AMOUNT: amountToken,
    detect: function(text) {
      return /ANEXT/i.test(text) && /Account Statement/i.test(text) && /Balance Brought Forward|Account Summary|Daily\s+Balance|Opening Balance/i.test(text);
    },
    parse: function(text) {
      return this.parseSection(primarySection(text), text);
    },
    parseSection: function(section, text = section) {
      var _a2;
      const accountNumber = this._extractAccountNumber(text);
      const period2 = this._extractStatementPeriod(text);
      section = withoutPeriodHeaders(section, text).replace(/(\d\.\d{2})[ \t]+DR(?=[ \t]*\r?$)/gim, "$1DR");
      const res = layouts.parse(section, this);
      let closingBalance = (_a2 = res.closingBalance) != null ? _a2 : null;
      const carried = section.match(closingField);
      if (carried) closingBalance = readBalance(carried[1]);
      let openingBalance = res.openingBalance;
      if (openingBalance === null && res.transactions.length) {
        const t0 = res.transactions[0];
        if (t0.balance !== null) {
          openingBalance = t0.balance - (t0.incoming || 0) + (t0.outgoing || 0);
        }
      }
      const statement = {
        bank: this.BANK_NAME,
        accountNumber,
        statementPeriod: period2,
        openingBalance,
        closingBalance,
        transactions: res.transactions,
        statementTotals: res.statementTotals || null
      };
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
    _extractNewFormat: function(sectionText) {
      const self = this;
      const AMT = amountToken;
      const dateHead = new RegExp("^(" + this._DATE + ")\\s+(.*)$");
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
        /^Account Summary/i,
        /Opening Balance/i,
        /Closing Balance/i,
        /Total Debit/i,
        /Total Credit/i,
        /of which Interest Earned/i,
        /^Date\s+Description/i,
        /ANEXT Business Account/i,
        /^Account No/i,
        /^Period\b/i,
        /Issue Date/i
      ];
      const lines = sectionText.split("\n").map(function(l) {
        return l.trim();
      }).filter(function(l) {
        return l.length > 0;
      }).filter(function(l) {
        for (let k = 0; k < self._NOISE.length; k++) {
          if (self._NOISE[k].test(l)) return false;
        }
        for (let k = 0; k < drop.length; k++) {
          if (drop[k].test(l)) return false;
        }
        return true;
      });
      const transactions = [];
      const pending = [];
      const daily = /* @__PURE__ */ new Map();
      let lastPaired = null;
      function recordBalance(tx, value) {
        var _a2;
        if (!tx || value === "-" || value == null) return;
        const key = (_a2 = tx.date) == null ? void 0 : _a2.getTime();
        const amount2 = readBalance(value);
        if (daily.has(key) && daily.get(key) !== amount2) tx.conflict = true;
        daily.set(key, amount2);
      }
      function pair(tx, tokens) {
        if (!tx) return;
        tx.amounts = tokens;
        lastPaired = tx;
        recordBalance(tx, tokens[2]);
      }
      lines.forEach(function(line) {
        const m = line.match(dateHead);
        if (m) {
          const toks2 = m[2].trim().split(/\s+/);
          const trailing = [];
          while (toks2.length && AMT.test(toks2[toks2.length - 1])) trailing.unshift(toks2.pop());
          const t = {
            date: self._parseAnextDate(m[1]),
            description: toks2.join(" ").trim(),
            amounts: null
          };
          transactions.push(t);
          if (trailing.includes("-")) pair(t, trailing);
          else {
            pending.push(t);
            if (trailing.length === 1) recordBalance(t, trailing[0]);
          }
          return;
        }
        const toks = line.split(/\s+/).filter(function(x2) {
          return x2.length;
        });
        const allAmt = toks.length > 0 && toks.every(function(x2) {
          return AMT.test(x2);
        });
        if (allAmt && toks.indexOf("-") !== -1) {
          pair(pending.shift(), toks);
        } else if (allAmt) {
          if (toks.length === 1) recordBalance(lastPaired, toks[0]);
        } else if (transactions.length) {
          transactions[transactions.length - 1].description += " " + line;
        }
      });
      const out = transactions.map(function(t, index) {
        var _a2, _b2, _c, _d;
        const a = t.amounts || [];
        const debit = a[0], credit = a[1];
        const desc = t.description;
        const day = (_a2 = t.date) == null ? void 0 : _a2.getTime();
        const lastOfDay = day !== ((_c = (_b2 = transactions[index + 1]) == null ? void 0 : _b2.date) == null ? void 0 : _c.getTime());
        return {
          date: t.date,
          description: desc,
          outgoing: movement(debit),
          incoming: movement(credit),
          balance: lastOfDay ? (_d = daily.get(day)) != null ? _d : null : null,
          ...t.conflict ? { parseWarning: "Conflicting daily balances" } : {},
          payerPayee: self._extractCounterparty(desc)
        };
      });
      return {
        openingBalance,
        closingBalance,
        statementTotals,
        transactions: out
      };
    },
    // -----------------------------------------------------------------------
    _extractAccountNumber: function(text) {
      const m = text.match(/Account\s*(?:No|Number)\.?\s*[:：]?\s*([0-9]{5,})/i);
      return m ? m[1] : null;
    },
    _extractStatementPeriod: function(text) {
      const d = "(\\d{1,2}[\\s-][A-Za-z]{3,9}[\\s-]\\d{4})";
      const m = text.match(new RegExp("(?:Statement\\s+)?Period\\s*[:\uFF1A]?\\s*" + d + "\\s*to\\s*" + d, "i"));
      if (!m) return { start: null, end: null };
      return { start: this._parseAnextDate(m[1]), end: this._parseAnextDate(m[2]) };
    },
    _parseAnextDate: parseDate,
    // Header/footer/page-furniture lines to drop before parsing. These carry
    // no transaction data and would otherwise inject junk into descriptions.
    _NOISE: [
      /^Account Statement/i,
      /^Account\s*No/i,
      /^(Statement\s+)?Period/i,
      /Issue Date/i,
      /^SGD$/i,
      /^USD$/i,
      /^CNH$/i,
      /^EUR$/i,
      /ANEXT\.com/i,
      /ANEXT Bank Pte/i,
      /^Page\s*\d/i,
      /^\d+\s*\/\s*\d+$/,
      /subsidiary of Ant Group/i,
      /Co\.\s*Reg/i,
      /Incorporated in Singapore/i,
      /^Important Notes/i,
      /^Please examine/i,
      /^For more information/i,
      /^©/,
      /^Bringing about/i
    ],
    _extractTransactions: function(sectionText) {
      const self = this;
      const lines = sectionText.split("\n").map(function(l) {
        return l.trim();
      }).filter(function(l) {
        return l.length > 0;
      }).filter(function(l) {
        for (let k = 0; k < self._NOISE.length; k++) {
          if (self._NOISE[k].test(l)) return false;
        }
        return true;
      });
      let s = " " + lines.join(" ") + " ";
      s = s.replace(/Date\s+Description\s+Debit\s+Credit\s+(Daily\s+)?Balance/gi, " ");
      let openingBalance = null;
      const om = s.match(openingField) || s.match(broughtForward);
      if (om) openingBalance = readBalance(om[1]);
      s = s.replace(new RegExp("Balance Carried Forward\\s+" + balanceField, "gi"), " ");
      s = s.replace(/Account Summary/gi, " ");
      s = s.replace(/of which Interest Earned\s+[\d,]+\.\d{2}/gi, " ");
      s = s.replace(new RegExp("Opening Balance\\s+" + balanceField, "gi"), " ");
      s = s.replace(new RegExp("Closing Balance\\s+" + balanceField, "gi"), " ");
      s = s.replace(/Total Debit\s+[\d,]+\.\d{2}/gi, " ");
      s = s.replace(/Total Credit\s+[\d,]+\.\d{2}/gi, " ");
      s = s.replace(new RegExp("(" + this._DATE + "\\s+)?Balance Brought Forward\\s+" + balanceField, "gi"), " ");
      s = s.replace(/Total\s+[\d,]+\.\d{2}/gi, " ");
      const dates = s.match(new RegExp(this._DATE, "g")) || [];
      const chunks = s.split(new RegExp(this._DATE));
      const amtTokens = s.split(/\s+/).filter(function(t) {
        return self._AMOUNT.test(t);
      });
      const triples = [];
      for (let i2 = 0; i2 + 3 <= amtTokens.length; i2 += 3) {
        triples.push([amtTokens[i2], amtTokens[i2 + 1], amtTokens[i2 + 2]]);
      }
      const n = Math.min(dates.length, triples.length);
      const transactions = [];
      for (let i2 = 0; i2 < n; i2++) {
        const date = this._parseAnextDate(dates[i2].trim());
        const desc = (chunks[i2 + 1] || "").split(/\s+/).filter(function(t) {
          return t.length > 0 && !self._AMOUNT.test(t);
        }).join(" ").trim();
        const debit = triples[i2][0], credit = triples[i2][1], balance = triples[i2][2];
        transactions.push({
          date,
          description: desc,
          outgoing: movement(debit),
          incoming: movement(credit),
          balance: balance === "-" ? null : readBalance(balance),
          payerPayee: this._extractCounterparty(desc)
        });
      }
      if (dates.length !== triples.length && transactions.length > 0) {
        transactions[transactions.length - 1].parseWarning = "Row/amount mismatch: " + dates.length + " dated rows vs " + triples.length + " amount triples";
      }
      return { openingBalance, transactions };
    },
    /**
     * Pulls the real counterparty from "... From/to <name> (Account Ending ####)".
     * Returns '' for interest/fee/loan lines that have no From/to party.
     */
    _extractCounterparty: function(description) {
      const m = String(description || "").match(/\b(?:From|To)\s+(.+?)\s*(?:\(Account Ending|\(A\/C|\(Account No|$)/i);
      if (!m) return "";
      return m[1].replace(/\s+/g, " ").trim();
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
    guessType: function(transaction2) {
      const desc = (transaction2.description || "").toUpperCase();
      if (transaction2.incoming !== null && desc.indexOf("INTEREST EARNED") !== -1) {
        transaction2.payerPayee = this.BANK_NAME;
        return "BANK INTEREST";
      }
      if (/(MONTHLY ACCOUNT FEE|ACCOUNT FEE|SERVICE CHARGE|SERVICE FEE|FALL BELOW FEE|ADMIN FEE|MONTHLY FEE|BANK CHARGE)/.test(desc)) {
        transaction2.payerPayee = this.BANK_NAME;
        return "BANK CHARGES";
      }
      return "";
    }
  };
  var anext_default = ParserAnext;

  // src/core/parsers/dbs.js
  var dateToken = "\\d{1,2}-[A-Za-z]{3}-\\d{2,4}";
  var combined = new RegExp("^(" + dateToken + ")\\s+(" + dateToken + ")\\s+(.*)$");
  var split = new RegExp("^(" + dateToken + ")\\s+(.*)$");
  var ending = new RegExp("(?:^|\\s)" + balanceField + "$", "i");
  var broughtForward2 = new RegExp("Balance Brought Forward\\s+" + balanceField + "(?=\\s|$)", "i");
  function printedMovement(detail2) {
    const printed = detail2.match(ending);
    if (printed && !/^[\d,]+\.\d{2}$/.test(printed[1])) {
      throw new Error("Signed DBS movement in unsigned column.");
    }
    return printed;
  }
  var layouts2 = bankLayouts({
    id: "combined-row",
    matches: (line) => combined.test(line),
    parse(line, parser, entries, balances) {
      const row = line.match(combined);
      if (!row) return false;
      const last = row[3].match(ending);
      const detail2 = last ? row[3].slice(0, last.index).trim() : row[3];
      const printed = printedMovement(detail2);
      entries.push({
        date: parser._parseDate(row[1]),
        descTokens: [printed ? detail2.slice(0, printed.index).trim() : detail2],
        printedAmount: printed ? parser._toNumber(printed[1]) : null
      });
      if (last) balances.push(readBalance(last[1]));
      return true;
    }
  }, {
    id: "split-row",
    matches: (line) => split.test(line),
    parse(line, parser, entries, balances) {
      const [, date, body] = line.match(split);
      const rest = body.trim();
      if (parser._AMOUNT.test(rest)) {
        balances.push(readBalance(rest));
      } else {
        const printed = printedMovement(rest);
        entries.push({
          date: parser._parseDate(date),
          descTokens: [(printed ? rest.slice(0, printed.index) : rest).replace(/\s+/g, " ").trim()],
          printedAmount: printed ? parser._toNumber(printed[1]) : null
        });
      }
      return true;
    }
  });
  var ParserDbs = {
    layouts: layouts2,
    VERSION: "1.2.0",
    BANK_NAME: "DBS",
    _DATE: dateToken,
    // "04-May-26" or "01-May-2026"
    _AMOUNT: balanceToken,
    detect: function(text) {
      return /DBS\s*Bank/i.test(text) && /Account Statement/i.test(text) && /Balance Brought Forward|Withdrawal\s+Deposit\s+Balance/i.test(text);
    },
    parse: function(text) {
      return this.parseSection(primarySection(text), text);
    },
    parseSection: function(section, text = section) {
      const accountNumber = this._extractAccountNumber(text);
      const period2 = this._extractStatementPeriod(text);
      for (const line of text.split("\n")) {
        if (!/^\d{1,2}-[a-z]{3}-\d{2,4}\s+to\s+/i.test(line.trim())) continue;
        const page = this._extractStatementPeriod(line);
        const id = this._extractAccountNumber(line);
        if (+page.start !== +period2.start || +page.end !== +period2.end || id && id !== accountNumber) {
          throw new Error("Inconsistent DBS page identity.");
        }
      }
      const res = this._extractTransactions(section);
      let closingBalance = null;
      for (let i2 = res.transactions.length - 1; i2 >= 0; i2--) {
        if (res.transactions[i2].balance !== null) {
          closingBalance = res.transactions[i2].balance;
          break;
        }
      }
      const carried = section.match(closingField);
      if (carried) closingBalance = readBalance(carried[1]);
      let openingBalance = res.openingBalance;
      if (openingBalance === null && res.transactions.length) {
        const t0 = res.transactions[0];
        if (t0.balance !== null) {
          openingBalance = t0.balance - (t0.incoming || 0) + (t0.outgoing || 0);
        }
      }
      const statement = {
        bank: this.BANK_NAME,
        accountNumber,
        statementPeriod: period2,
        openingBalance,
        closingBalance,
        transactions: res.transactions
      };
      const table = section.split(/Balance Carried Forward/i)[0];
      const totals3 = this._extractStatementTotals(table, text);
      if (totals3 !== null) statement.statementTotals = totals3;
      statement.balanceCheck = validateStatementBalance(statement);
      return statement;
    },
    // -----------------------------------------------------------------------
    _extractAccountNumber: function(text) {
      const m = text.match(/Account\s*No\.?\s*[:：]?\s*([\d\-]{6,})/i);
      return m ? m[1].replace(/\D/g, "") : null;
    },
    _extractStatementPeriod: function(text) {
      const d = "(\\d{1,2}-[A-Za-z]{3}-\\d{2,4})";
      const m = text.match(new RegExp(d + "\\s+to\\s+" + d, "i"));
      if (!m) return { start: null, end: null };
      return { start: this._parseDate(m[1]), end: this._parseDate(m[2]) };
    },
    _parseDate: parseDate,
    // Footer / message / header furniture to drop entirely. Add your own
    // company name/address here if it repeats as page-header noise in your
    // statements (see the note at the top of this file).
    _NOISE: [
      /^DBS\s*Bank/i,
      /Marina Boulevard/i,
      /dbs\.com/i,
      /^Account Statement/i,
      /^Details Of Your DBS/i,
      /^Page\s*\d+\s*of\s*\d+/i,
      /^SINGAPORE\s+\d/i,
      /^#\d+-\d+/i,
      /^Currency\s*:/i,
      /Transaction\s*Details/i,
      /^Withdrawal/i,
      /Value\s*Date/i,
      /^Date\s+Balance/i,
      /^Messages For You/i,
      /Discontinuation of/i,
      /Corporate ATM/i,
      /Cessation of/i,
      /go\.dbs\.com/i,
      /DEPOSIT INSURANCE/i,
      /^PLEASE (CHECK|NOTIFY)/i,
      /ALL TRANSACTIONS DONE/i,
      /OVERDRAFT INTEREST/i,
      /AMOUNT OVERDRAWN/i,
      /OVERDRAFT AMOUNT/i,
      /CR BALANCES/i,
      /BusinessCare/i,
      /^For any queries/i,
      /^Continue on the next page/i,
      /^•/,
      /INTEREST COMPUTATION/i,
      /CLEARING DAY/i,
      /FOREIGN CURRENCY DEPOSITS/i,
      /SUPPLEMENTARY RETIREMENT/i
    ],
    // Strip mid-line footer text OCR appended to a transaction line.
    _stripInline: function(s) {
      return s.replace(/\s*Co\.\s*Reg\.\s*No\..*$/i, "").replace(/\s*GST\s*Reg\s*No.*$/i, "");
    },
    /** Keep the transaction table; do not treat page furniture as a payee. */
    _cleanTransactionSection: function(text) {
      let header = true, finished = false;
      const date = new RegExp("^" + this._DATE + "\\s+");
      return String(text).split("\n").filter(function(raw) {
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
        if (/Withdrawal\s+Deposit\s+Balance\s*$/i.test(line)) {
          header = false;
          return false;
        }
        return !header;
      }).join("\n");
    },
    /** Optional DBS gross withdrawal/deposit summary, in printed column order. */
    _extractStatementTotals: function(text, columnContext) {
      if (!/\bWithdrawal\s+Deposit\b/i.test((columnContext || text).replace(/\s+/g, " "))) return null;
      const rows = text.split("\n").map(function(line) {
        return line.trim();
      }).filter(function(line) {
        return /^Total(?:\s+\d|\s*$)/i.test(line);
      });
      if (!rows.length) return null;
      const amount2 = "((?:\\d{1,3}(?:,\\d{3})+|\\d+)\\.\\d{2})";
      const pattern = new RegExp("^Total\\s+" + amount2 + "\\s+" + amount2 + "(?:\\s+No:)?$", "i");
      const match = rows.length === 1 ? rows[0].match(pattern) : null;
      return match ? { debit: this._toNumber(match[1]), credit: this._toNumber(match[2]) } : { debit: null, credit: null };
    },
    _extractTransactions: function(sectionText) {
      sectionText = this._cleanTransactionSection(sectionText);
      const self = this;
      const lines = sectionText.split("\n").map(function(l) {
        return self._stripInline(l.trim());
      }).filter(function(l) {
        return l.length > 0;
      }).filter(function(l) {
        for (let k = 0; k < self._NOISE.length; k++) {
          if (self._NOISE[k].test(l)) return false;
        }
        return true;
      });
      let openingBalance = null;
      const balances = [];
      const entries = [];
      lines.forEach(function(line) {
        if (/Balance Brought Forward/i.test(line)) {
          const m = line.match(broughtForward2);
          if (m && openingBalance === null) openingBalance = readBalance(m[1]);
          else if (openingBalance !== null && (!m || readBalance(m[1]) !== (balances.length ? balances[balances.length - 1] : openingBalance))) {
            throw new Error("DBS page opening does not match preceding balance.");
          }
          return;
        }
        if (layouts2.parse(line, self, entries, balances)) return;
        if (entries.length) entries[entries.length - 1].descTokens.push(line);
      });
      const transactions = [];
      const n = Math.min(entries.length, balances.length);
      let prev = openingBalance !== null ? openingBalance : 0;
      for (let i2 = 0; i2 < n; i2++) {
        const balance = balances[i2];
        const delta = Math.round((balance - prev) * 100) / 100;
        const incoming = delta > 0;
        const amount2 = Math.abs(delta);
        const description = entries[i2].descTokens.join(" ").replace(/\s+/g, " ").trim();
        const transaction2 = {
          date: entries[i2].date,
          description,
          outgoing: incoming ? null : amount2,
          incoming: incoming ? amount2 : null,
          balance,
          payerPayee: this._extractCounterparty(description),
          printedAmount: entries[i2].printedAmount
        };
        if (amount2 === 0) {
          transaction2.parseWarning = "Zero-value financial transaction";
        } else if (entries[i2].printedAmount !== null && Math.abs(entries[i2].printedAmount - amount2) >= 5e-3) {
          transaction2.parseWarning = "Printed amount " + entries[i2].printedAmount.toFixed(2) + " does not match running-balance movement " + amount2.toFixed(2);
        }
        transactions.push(transaction2);
        prev = balance;
      }
      if (entries.length !== balances.length && transactions.length > 0) {
        transactions[transactions.length - 1].parseWarning = "Row/balance mismatch: " + entries.length + " detail rows vs " + balances.length + " balances";
      }
      return { openingBalance, transactions };
    },
    /**
     * DBS descriptions carry the counterparty as a standalone chunk (e.g.
     * "SOME COMPANY PTE. LTD."). Direction (payer vs payee) is left to your own
     * logic, so we only surface an obvious company name here.
     */
    _extractCounterparty: function(description) {
      const m = String(description || "").match(/\b([A-Z][A-Za-z0-9&.,'\- ]+?PTE\.?\s*LTD\.?)/);
      return m ? m[1].replace(/\s+/g, " ").trim() : "";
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
    guessType: function(transaction2) {
      const desc = (transaction2.description || "").toUpperCase();
      const incoming = transaction2.incoming !== null;
      if (incoming && /INTEREST/.test(desc)) {
        transaction2.payerPayee = this.BANK_NAME;
        return "BANK INTEREST";
      }
      if (/(MONTHLY ACCOUNT FEE|ACCOUNT FEE|SERVICE CHARGE|SERVICE FEE|FALL BELOW FEE|ADMIN FEE|BANK CHARGE)/.test(desc)) {
        transaction2.payerPayee = this.BANK_NAME;
        return "BANK CHARGES";
      }
      return "";
    }
  };
  var dbs_default = ParserDbs;

  // src/core/parsers/uob.js
  var normalizeHeadings = headingNormalizer([
    "Account Transaction Details",
    "Date Description Withdrawals Deposits Balance",
    "SGD SGD SGD"
  ]);
  var heading = /^Date Description Withdrawals Deposits Balance$/i;
  var details = /^Account Transaction Details$/i;
  var amount = "(" + magnitude + ")";
  var opening = new RegExp("^\\d{1,2} [a-z]{3} Balance B/F " + balanceField + "$", "i");
  var transaction = new RegExp("^(\\d{1,2} [a-z]{3}) (.+) " + amount + " " + balanceField + "$", "i");
  var totals = new RegExp("^Total " + [amount, amount, balanceField].join(" ") + "$", "i");
  function statementDate(value, start2, end2) {
    if (!start2 || !end2) return null;
    const date = parseDate(value + " " + start2.getFullYear());
    if (!date || date.getDate() !== parseInt(value, 10)) return null;
    if (date < start2) date.setFullYear(end2.getFullYear());
    return date >= start2 && date <= end2 ? date : null;
  }
  var layouts3 = tableLayouts("sgd-transactions", heading, normalizeHeadings);
  var ParserUob = {
    layouts: layouts3,
    VERSION: "1.2.0",
    BANK_NAME: "UOB",
    detect(text) {
      const compact = compactHeading(text);
      return (compact.includes("unitedoverseasbank") || /\bU\s*O\s*B\b/i.test(text)) && compact.includes("accounttransactiondetails") && (compact.includes("statementofaccount") || compact.includes("datedescriptionwithdrawalsdepositsbalance"));
    },
    // One SGD account per statement. Ignore the overview and the notices section.
    splitCurrencySections(text) {
      return [{ currency: "SGD", text }];
    },
    parse(text) {
      return layouts3.parse(text, this);
    },
    _parseTable(text) {
      const lines = text.split(/\r?\n/).map((line) => line.trim().replace(/\s+/g, " ")).filter(Boolean);
      const period2 = lines.join(" ").match(/\bPeriod\s*:?\s*(\d{1,2} [a-z]{3} \d{4}) to (\d{1,2} [a-z]{3} \d{4})/i);
      const start2 = period2 && parseDate(period2[1]);
      const end2 = period2 && parseDate(period2[2]);
      const transactions = [];
      let accountNumber = null, openingBalance = null, closingBalance = null;
      let previous = null, statementTotals = null, state = "overview", invalid = false;
      for (const line of lines) {
        if (details.test(line)) {
          state = "account";
          continue;
        }
        if (state === "overview") continue;
        if (state === "account") {
          const id = line.match(/\b(\d{3}-\d{3}-\d{3}-\d)\b/);
          if (id) {
            const number = id[1].replace(/-/g, "");
            if (accountNumber && accountNumber !== number) throw new Error("Multiple UOB accounts require separate parsing.");
            accountNumber = number;
          }
          if (heading.test(line)) state = "currency";
          continue;
        }
        if (state === "currency") {
          if (!/^SGD SGD SGD$/i.test(line)) throw new Error("Unsupported UOB currency or column layout.");
          state = "rows";
          continue;
        }
        if (/^Page \d+ of \d+|^United Overseas Bank|^Continue|^[- *]*End of Transaction/i.test(line)) {
          state = "overview";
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
          state = "overview";
          continue;
        }
        const match = line.match(transaction);
        if (match) {
          const date = statementDate(match[1], start2, end2);
          const printedAmount = toNumber(match[3]);
          const balance = readBalance(match[4]);
          const delta = Math.round((balance - previous) * 100);
          const row = {
            date,
            description: match[2],
            payerPayee: "",
            balance,
            printedAmount,
            outgoing: delta < 0 ? printedAmount : null,
            incoming: delta >= 0 ? printedAmount : null
          };
          if (!date || previous === null || Math.abs(delta) !== Math.round(printedAmount * 100)) {
            row.parseWarning = "Invalid UOB date or printed amount disagrees with balance movement.";
          }
          transactions.push(row);
          previous = balance;
        } else if (/^\d{1,2} [a-z]{3}\b|^Total\b/i.test(line) || !transactions.length) {
          invalid = true;
        } else {
          transactions[transactions.length - 1].description += " " + line;
        }
      }
      if ((invalid || !accountNumber) && transactions.length) {
        transactions[0].parseWarning = "Incomplete UOB account or transaction layout.";
      }
      const statement = {
        bank: "UOB",
        currency: "SGD",
        accountNumber,
        statementPeriod: { start: start2, end: end2 },
        openingBalance,
        closingBalance,
        transactions,
        statementTotals
      };
      if (!transactions.length && !invalid && accountNumber && start2 && end2 && start2 <= end2 && openingBalance !== null && openingBalance === closingBalance && (statementTotals == null ? void 0 : statementTotals.debit) === 0 && statementTotals.credit === 0) {
        statement.noActivity = true;
      }
      statement.balanceCheck = validateStatementBalance(statement);
      return statement;
    },
    guessType() {
      return "";
    }
  };
  var uob_default = ParserUob;

  // src/core/parsers/ocbc.js
  var normalizeHeadings2 = headingNormalizer([
    "Business Growth Account",
    "Account No",
    "Date Date Description Cheque Withdrawal Deposit Balance",
    "Balance B/F",
    "Balance C/F",
    "Total Withdrawals/Deposits"
  ]);
  var period = /^Business Growth Account (\d{1,2} [a-z]{3} \d{4}) to (\d{1,2} [a-z]{3} \d{4})$/i;
  var account = /^Account No\.? *:? *(\d{12})$/i;
  var heading2 = /^Date Date Description Cheque Withdrawal Deposit Balance$/i;
  var money = "(" + magnitude + ")";
  var opening2 = new RegExp("^Balance B/F " + balanceField + "$", "i");
  var closing = new RegExp("^Balance C/F " + balanceField + "$", "i");
  var totals2 = new RegExp("^Total Withdrawals/Deposits " + money + " " + money + "$", "i");
  var detail = new RegExp("^(\\d{1,2} [a-z]{3}) \\d{1,2} [a-z]{3} (.+) " + money + " " + balanceField + "$", "i");
  function checkedDate(value) {
    const date = parseDate(value);
    if (!date || date.getDate() !== parseInt(value, 10)) throw new Error("Invalid OCBC date.");
    return date;
  }
  function normalizeTable(text) {
    return normalizeHeadings2(text).replace(/^Business Growth Account[ \t]*\r?\n[ \t]*(?=\d{1,2} [a-z]{3} \d{4} to )/gim, "Business Growth Account ").replace(/^Date Date Description Cheque\s+Withdrawal Deposit Balance\s*$/gim, "Date Date Description Cheque Withdrawal Deposit Balance");
  }
  var layouts4 = tableLayouts("business-growth", heading2, normalizeTable);
  var ParserOcbc = {
    layouts: layouts4,
    VERSION: "1.1.0",
    BANK_NAME: "OCBC",
    detect(text) {
      const compact = compactHeading(text);
      const table = compact.includes("datedatedescriptionchequewithdrawaldepositbalance");
      if (!compact.includes("businessgrowthaccount")) return false;
      if (compact.includes("ocbcbank") && (compact.includes("statementofaccount") || table)) return true;
      return table && /accountno[.:]*\d{12}/.test(compact) && compact.includes("balanceb/f") && compact.includes("balancec/f") && compact.includes("totalwithdrawals/deposits");
    },
    // The supported Business Growth layout is an SGD account. Currency codes
    // in payment references or the abbreviation guide are not table headings.
    splitCurrencySections(text) {
      return [{ currency: "SGD", text }];
    },
    parse(text) {
      return layouts4.parse(text, this);
    },
    _parseTable(text) {
      const transactions = [];
      let start2, end2, accountNumber, pagePeriod, pageAccount;
      let openingBalance = null, closingBalance = null, statementTotals = null;
      let previous = null, state = "header";
      const footer = /^(?:Please |Deposit Insurance|OCBC Bank|Page \d+ of )/i;
      for (const raw of text.split(/\r?\n/)) {
        const line = raw.trim().replace(/\s+/g, " ");
        if (!line) continue;
        const range = line.match(period);
        if (state === "summary" && (footer.test(line) || range)) {
          state = "summaryHeader";
          pageAccount = pagePeriod = false;
        }
        if (state === "summaryHeader" && /^(?:Balance [BC]\/F|Total Withdrawals|\d{1,2} [a-z]{3} \d{1,2} )/i.test(line)) {
          throw new Error("Unexpected OCBC data before summary header.");
        }
        if (range) {
          const from = checkedDate(range[1]), to = checkedDate(range[2]);
          if (from > to || start2 && (+start2 !== +from || +end2 !== +to)) {
            throw new Error("Inconsistent OCBC statement periods.");
          }
          start2 = from;
          end2 = to;
          pagePeriod = true;
          if (state !== "summaryHeader") state = "header";
          continue;
        }
        const id = line.match(account);
        if (id) {
          if (accountNumber && accountNumber !== id[1]) throw new Error("Mixed OCBC accounts.");
          accountNumber = id[1];
          pageAccount = true;
          continue;
        }
        if (heading2.test(line)) {
          if (!pageAccount || !pagePeriod || closingBalance !== null && state !== "summaryHeader") {
            throw new Error("Missing or unexpected OCBC page header.");
          }
          pageAccount = pagePeriod = false;
          state = state === "summaryHeader" ? "summary" : "rows";
          continue;
        }
        if (state === "header" || state === "summaryHeader") continue;
        if (state === "summary") {
          const summary = line.match(totals2);
          if (!summary) throw new Error("Missing OCBC withdrawal/deposit totals.");
          statementTotals = { debit: toNumber(summary[1]), credit: toNumber(summary[2]) };
          state = "header";
          continue;
        }
        if (footer.test(line)) {
          state = "header";
          continue;
        }
        const first = line.match(opening2);
        if (first) {
          if (previous !== null) throw new Error("Duplicate OCBC opening balance.");
          previous = openingBalance = readBalance(first[1]);
          continue;
        }
        const last = line.match(closing);
        if (last) {
          closingBalance = readBalance(last[1]);
          state = "summary";
          continue;
        }
        const row = line.match(detail);
        if (!row) {
          if (!transactions.length || /^\d{1,2} [a-z]{3} \d{1,2} |^Balance [BC]\/F|^Total Withdrawals/i.test(line)) {
            throw new Error("Unreadable OCBC transaction or balance.");
          }
          transactions[transactions.length - 1].description += " " + line;
          continue;
        }
        let date = checkedDate(row[1] + " " + start2.getFullYear());
        if (date < start2) date = checkedDate(row[1] + " " + end2.getFullYear());
        if (date < start2 || date > end2) throw new Error("OCBC posting outside statement period.");
        const printedAmount = toNumber(row[3]), balance = readBalance(row[4]);
        const delta = Math.round(balance * 100) - Math.round(previous * 100);
        const tx = {
          date,
          description: row[2],
          payerPayee: "",
          printedAmount,
          balance,
          outgoing: delta < 0 ? printedAmount : null,
          incoming: delta >= 0 ? printedAmount : null
        };
        if (previous === null || Math.abs(delta) !== Math.round(printedAmount * 100)) {
          tx.parseWarning = "OCBC printed amount disagrees with balance movement.";
        }
        transactions.push(tx);
        previous = balance;
      }
      if (!statementTotals) throw new Error("Incomplete OCBC statement summary.");
      const statement = {
        bank: "OCBC",
        currency: "SGD",
        accountNumber,
        statementPeriod: { start: start2, end: end2 },
        openingBalance,
        closingBalance,
        statementTotals,
        transactions
      };
      statement.balanceCheck = validateStatementBalance(statement);
      return statement;
    },
    guessType() {
      return "";
    }
  };
  var ocbc_default = ParserOcbc;

  // src/core/registry.js
  var parsers = [anext_default, dbs_default, ocbc_default, uob_default];
  function registerParser(parser) {
    if (typeof (parser == null ? void 0 : parser.detect) !== "function" || typeof parser.parse !== "function") {
      throw new TypeError("A parser needs detect(text) and parse(text).");
    }
    if (parsers.includes(parser)) throw new Error("Parser already registered");
    parsers.push(parser);
  }
  function pickParser(text) {
    const matches = parsers.filter((parser) => parser.detect(text));
    if (matches.length > 1) throw new Error("Multiple bank parsers match this statement.");
    if (!matches.length) throw new Error("Unsupported statement layout.");
    return matches[0];
  }

  // src/core/utils/sanitizeFixture.js
  var mask = (value) => value.replace(/\S/g, "X");
  var digits = (value) => value.replace(/\d/g, "0");
  var boundary = /^(?:Account\s+(?:No|Number|Statement|Summary)|(?:Statement )?Period|Currency|Date Description|Transaction Date|Balance (?:Brought|Carried)|Opening Balance|Closing Balance|Total\b|Issue Date|Page \d|[A-Z]{3}$|Withdrawal Deposit|Value Date|Continue on|Messages For You|\d{1,2}[- /][A-Za-z0-9]{2,9}[- /]\d{2,4}|\d{4}-\d\d-\d\d)/i;
  var preserve = /\b\d{1,2}[- /](?:[a-z]{3,9}|\d\d)[- /]\d{2,4}\b|\b\d{4}-\d\d-\d\d\b|[\d,]+\.\d{2}\b|[^\s]+/gi;
  function maskParty(text) {
    return text.replace(preserve, (token) => /^(?:-|[\d,]+\.\d{2}|\d{1,2}[- /].+[- /]\d{2,4}|\d{4}-\d\d-\d\d)$/i.test(token) ? token : mask(token));
  }
  function prepareFixtureText(rawText, { sanitize = true, extraRedactions = [], bankRules = [] } = {}) {
    if (!sanitize) return rawText;
    let holder = false, transfer = false;
    let text = rawText.split(/(\r\n?|\n)/).map((line) => {
      if (!line.trim()) return line;
      if (boundary.test(line.trim())) holder = transfer = false;
      const label = line.match(/^\s*(?:Account\s*(?:Holder(?:'s)?(?: Name)?|Name)|Customer Name|Address)\s*[:\uFF1A]?\s*/i);
      if (label) {
        holder = true;
        return label[0] + mask(line.slice(label[0].length));
      }
      if (/^\s*(?:.*\bAccount Statement|Page\s+\d+(?:\s*(?:of|\/)\s*\d+)?)\s*$/i.test(line)) {
        holder = true;
        return line;
      }
      if (holder && !/^\s*(?:DBS Bank|ANEXT Bank|ANEXT Business Account|ANEXT\.com)/i.test(line)) return maskParty(line);
      const prefix = line.match(/\b(?:FAST|PAYNOW|GIRO|TRANSFER)\b(?:\s+(?:TRANSFER|PAYMENT|FROM|TO)\b)*/i);
      if (prefix) {
        transfer = true;
        const end2 = prefix.index + prefix[0].length;
        return line.slice(0, end2) + maskParty(line.slice(end2));
      }
      if (transfer) return maskParty(line);
      if (/^\s*[^\d].*\bPTE\.?\s+LTD\.?\s*$/i.test(line)) return maskParty(line);
      return line;
    }).join("");
    text = text.replace(/\b(?:19|20)\d{7}[A-Z]\b/gi, mask).replace(
      /((?:Account|A\/C|Acct)\s*(?:No\.?|Number|Ending|#)?\s*[:\uFF1A]?\s*)(\d(?:[ -]?\d){3,})/gi,
      (_, label, number) => label + digits(number)
    ).replace(/\b\d{3,}-\d{3,}-\d+\b/g, digits);
    text = text.replace(/\b(?:\d{4}-\d\d-\d\d|\d{1,2}[- /](?:[a-z]{3,9}|\d\d)[- /]\d{2,4}|[\d,]+\.\d{2})\b|\b[a-z0-9_-]{7,}\b/gi, (token) => {
      if (/^(?:\d{4}-\d\d-\d\d|\d{1,2}[- /](?:[a-z]{3,9}|\d\d)[- /]\d{2,4}|[\d,]+\.\d{2})$/i.test(token)) return token;
      if (/^\d+$/.test(token)) return digits(token);
      return /\d/.test(token) ? mask(token) : token;
    });
    text = text.replace(
      /(\b(?:ref(?:erence)?|txn|id)\b[ \t]*[:#-]?[ \t]*)([a-z]{6,})\b/gi,
      (_, label, id) => label + mask(id)
    );
    for (const rule of [...bankRules, ...extraRedactions]) {
      if (typeof rule === "string") {
        if (rule) text = text.split(rule).join(mask(rule));
      } else {
        text = text.replace(new RegExp(rule.source, rule.global ? rule.flags : rule.flags + "g"), mask);
      }
    }
    return text;
  }

  // src/exporters/rows.js
  var defaults = [
    "bank",
    "accountNumber",
    "date",
    "currency",
    "description",
    "outgoing",
    "incoming",
    "balance"
  ];
  function toRows(input, { columns: columns2 = defaults, currencies, includeHeaders = true } = {}) {
    const rows = includeHeaders ? [columns2.slice()] : [];
    for (const statement of Array.isArray(input) ? input : [input]) {
      if (currencies && !currencies.includes(statement.currency)) continue;
      for (const tx of statement.transactions) {
        const row = {
          ...tx,
          bank: statement.bank,
          accountNumber: statement.accountNumber,
          currency: statement.currency,
          date: dayKey(tx.date)
        };
        rows.push(columns2.map((key) => {
          var _a2;
          return (_a2 = row[key]) != null ? _a2 : "";
        }));
      }
    }
    return rows;
  }

  // src/exporters/csv.js
  function escapeCell(value, safe) {
    let text = String(value);
    if (safe && typeof value === "string" && /^\s*[=+@-]/.test(text)) text = "'" + text;
    return /[",\r\n]/.test(text) ? '"' + text.replace(/"/g, '""') + '"' : text;
  }
  function toCSV(input, options = {}) {
    return toRows(input, options).map(
      (row) => row.map((value) => escapeCell(value, options.escapeFormulas)).join(",")
    ).join("\r\n");
  }

  // src/core/index.js
  function parseStatements(text, options) {
    return parseMany(pickParser(text), text, options);
  }
  function parseStatement(text) {
    return parseOne(pickParser(text), text);
  }

  // src/extractors/pdfjs.js
  function aligned(part, edge) {
    return part.width > 0 && Math.abs(part.x + part.width - edge) <= part.height / 2;
  }
  function dbsTotal(parts, edges) {
    if (!edges || parts.length !== 2 || !/^Total$/i.test(parts[0].text)) return null;
    const movement2 = parts[1];
    const debit = aligned(movement2, edges[0]), credit = aligned(movement2, edges[1]);
    if (debit === credit || !/^[\d,]+\.\d{2}$/.test(movement2.text)) return null;
    return debit ? "Total " + movement2.text + " 0.00" : "Total 0.00 " + movement2.text;
  }
  function uobTotal(parts, edges) {
    if (edges && parts.length >= 3 && /^DR$/i.test(parts[parts.length - 1].text)) {
      const closing3 = parts[parts.length - 2];
      if (aligned(closing3, edges[2])) {
        parts = [...parts.slice(0, -2), { ...closing3, text: closing3.text + " DR" }];
      }
    }
    if (edges && parts.length === 2 && /^Total$/i.test(parts[0].text) && aligned(parts[1], edges[2]) && !aligned(parts[1], edges[0]) && !aligned(parts[1], edges[1])) {
      return "Total 0.00 0.00 " + parts[1].text;
    }
    if (!edges || parts.length !== 3 || !/^Total$/i.test(parts[0].text)) return null;
    const [, movement2, closing2] = parts;
    if (!aligned(closing2, edges[2])) return null;
    const debit = aligned(movement2, edges[0]);
    const credit = aligned(movement2, edges[1]);
    if (debit === credit) return null;
    return ["Total", debit ? movement2.text : "0.00", credit ? movement2.text : "0.00", closing2.text].join(" ");
  }
  function pageText(items) {
    var _a2;
    const fragments = [];
    let separated = false;
    for (const item of items) {
      if (!((_a2 = item.str) == null ? void 0 : _a2.trim())) {
        if (item.str) separated = true;
        continue;
      }
      fragments.push({
        x: item.transform[4],
        y: item.transform[5],
        width: item.width || 0,
        height: item.height || 10,
        text: item.str.trim(),
        space: /\s$/.test(item.str),
        leadingSpace: separated || /^\s/.test(item.str)
      });
      separated = false;
    }
    fragments.sort((a, b) => b.y - a.y);
    const rows = [];
    let row;
    for (const part of fragments) {
      if (!row || row[0].y - part.y > Math.min(row[0].height, part.height) * 0.35) {
        row = [];
        rows.push(row);
      }
      row.push(part);
    }
    let uobHeading = false, edges = null, dbsEdges = null;
    return rows.map((parts) => {
      var _a3, _b2, _c;
      parts.sort((a, b) => a.x - b.x);
      let line = "", previous;
      for (const part of parts) {
        if (previous && (previous.space || part.leadingSpace || !previous.width || part.x - previous.x - previous.width > part.height * 0.12)) line += " ";
        line += part.text;
        previous = part;
      }
      if (uobHeading && parts.length === 3 && parts.every((p) => /^SGD$/i.test(p.text))) {
        edges = parts.map((p) => p.x + p.width);
      }
      uobHeading = /^Date Description Withdrawals Deposits Balance$/i.test(line);
      if (/Withdrawal Deposit Balance$/i.test(line) && /^Withdrawal$/i.test((_a3 = parts[parts.length - 3]) == null ? void 0 : _a3.text) && /^Deposit$/i.test((_b2 = parts[parts.length - 2]) == null ? void 0 : _b2.text)) {
        dbsEdges = parts.slice(-3, -1).map((p) => p.x + p.width);
      }
      const total = (_c = uobTotal(parts, edges)) != null ? _c : dbsTotal(parts, dbsEdges);
      if (/^Total\b|End of Transaction/i.test(line)) edges = dbsEdges = null;
      return total != null ? total : line;
    }).join("\n");
  }
  async function extractPdfText(bytes, pdfjs = globalThis.pdfjsLib, { recognizePage } = {}) {
    if (!pdfjs) throw new Error("PDF reader unavailable. Check your connection and reload.");
    const task = pdfjs.getDocument({ data: new Uint8Array(bytes), isEvalSupported: false });
    try {
      const pdf = await task.promise;
      const pages = [];
      for (let i2 = 1; i2 <= pdf.numPages; i2++) {
        const page = await pdf.getPage(i2);
        try {
          const text = pageText((await page.getTextContent()).items);
          if (text.trim() || !recognizePage) {
            pages.push(text);
          } else if ((await page.getOperatorList()).fnArray.length) {
            pages.push(await recognizePage(page, i2, pdf.numPages));
          }
        } finally {
          page.cleanup();
        }
      }
      return pages.join("\n");
    } finally {
      await task.destroy();
    }
  }

  // node_modules/fflate/esm/browser.js
  var u8 = Uint8Array;
  var u16 = Uint16Array;
  var i32 = Int32Array;
  var fleb = new u8([
    0,
    0,
    0,
    0,
    0,
    0,
    0,
    0,
    1,
    1,
    1,
    1,
    2,
    2,
    2,
    2,
    3,
    3,
    3,
    3,
    4,
    4,
    4,
    4,
    5,
    5,
    5,
    5,
    0,
    /* unused */
    0,
    0,
    /* impossible */
    0
  ]);
  var fdeb = new u8([
    0,
    0,
    0,
    0,
    1,
    1,
    2,
    2,
    3,
    3,
    4,
    4,
    5,
    5,
    6,
    6,
    7,
    7,
    8,
    8,
    9,
    9,
    10,
    10,
    11,
    11,
    12,
    12,
    13,
    13,
    /* unused */
    0,
    0
  ]);
  var clim = new u8([16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15]);
  var freb = function(eb, start2) {
    var b = new u16(31);
    for (var i2 = 0; i2 < 31; ++i2) {
      b[i2] = start2 += 1 << eb[i2 - 1];
    }
    var r = new i32(b[30]);
    for (var i2 = 1; i2 < 30; ++i2) {
      for (var j = b[i2]; j < b[i2 + 1]; ++j) {
        r[j] = j - b[i2] << 5 | i2;
      }
    }
    return { b, r };
  };
  var _a = freb(fleb, 2);
  var fl = _a.b;
  var revfl = _a.r;
  fl[28] = 258, revfl[258] = 28;
  var _b = freb(fdeb, 0);
  var fd = _b.b;
  var revfd = _b.r;
  var rev = new u16(32768);
  for (i = 0; i < 32768; ++i) {
    x = (i & 43690) >> 1 | (i & 21845) << 1;
    x = (x & 52428) >> 2 | (x & 13107) << 2;
    x = (x & 61680) >> 4 | (x & 3855) << 4;
    rev[i] = ((x & 65280) >> 8 | (x & 255) << 8) >> 1;
  }
  var x;
  var i;
  var hMap = (function(cd, mb, r) {
    var s = cd.length;
    var i2 = 0;
    var l = new u16(mb);
    for (; i2 < s; ++i2) {
      if (cd[i2])
        ++l[cd[i2] - 1];
    }
    var le = new u16(mb);
    for (i2 = 1; i2 < mb; ++i2) {
      le[i2] = le[i2 - 1] + l[i2 - 1] << 1;
    }
    var co;
    if (r) {
      co = new u16(1 << mb);
      var rvb = 15 - mb;
      for (i2 = 0; i2 < s; ++i2) {
        if (cd[i2]) {
          var sv = i2 << 4 | cd[i2];
          var r_1 = mb - cd[i2];
          var v = le[cd[i2] - 1]++ << r_1;
          for (var m = v | (1 << r_1) - 1; v <= m; ++v) {
            co[rev[v] >> rvb] = sv;
          }
        }
      }
    } else {
      co = new u16(s);
      for (i2 = 0; i2 < s; ++i2) {
        if (cd[i2]) {
          co[i2] = rev[le[cd[i2] - 1]++] >> 15 - cd[i2];
        }
      }
    }
    return co;
  });
  var flt = new u8(288);
  for (i = 0; i < 144; ++i)
    flt[i] = 8;
  var i;
  for (i = 144; i < 256; ++i)
    flt[i] = 9;
  var i;
  for (i = 256; i < 280; ++i)
    flt[i] = 7;
  var i;
  for (i = 280; i < 288; ++i)
    flt[i] = 8;
  var i;
  var fdt = new u8(32);
  for (i = 0; i < 32; ++i)
    fdt[i] = 5;
  var i;
  var flm = /* @__PURE__ */ hMap(flt, 9, 0);
  var fdm = /* @__PURE__ */ hMap(fdt, 5, 0);
  var shft = function(p) {
    return (p + 7) / 8 | 0;
  };
  var slc = function(v, s, e) {
    if (s == null || s < 0)
      s = 0;
    if (e == null || e > v.length)
      e = v.length;
    return new u8(v.subarray(s, e));
  };
  var ec = [
    "unexpected EOF",
    "invalid block type",
    "invalid length/literal",
    "invalid distance",
    "stream finished",
    "no stream handler",
    ,
    // determined by compression function
    "no callback",
    "invalid UTF-8 data",
    "invalid extra field",
    "date not in range 1980-2099",
    "filename too long",
    "stream finishing",
    "invalid zip data",
    // determined by unknown compression method
    "comment too long"
  ];
  var err = function(ind, msg, nt) {
    var e = new Error(msg || ec[ind]);
    e.code = ind;
    if (Error.captureStackTrace)
      Error.captureStackTrace(e, err);
    if (!nt)
      throw e;
    return e;
  };
  var wbits = function(d, p, v) {
    v <<= p & 7;
    var o = p / 8 | 0;
    d[o] |= v;
    d[o + 1] |= v >> 8;
  };
  var wbits16 = function(d, p, v) {
    v <<= p & 7;
    var o = p / 8 | 0;
    d[o] |= v;
    d[o + 1] |= v >> 8;
    d[o + 2] |= v >> 16;
  };
  var hTree = function(d, mb) {
    var t = [];
    for (var i2 = 0; i2 < d.length; ++i2) {
      if (d[i2])
        t.push({ s: i2, f: d[i2] });
    }
    var s = t.length;
    var t2 = t.slice();
    if (s <= 1) {
      var c = s && t[0].s;
      var v = new u8(c + 1);
      v[c] = 1;
      return { t: v, l: 1 };
    }
    t.sort(function(a, b) {
      return a.f - b.f;
    });
    t.push({ s: -1, f: 25001 });
    var l = t[0], r = t[1], i0 = 0, i1 = 1, i22 = 2;
    t[0] = { s: -1, f: l.f + r.f, l, r };
    while (i1 != s - 1) {
      l = t[t[i0].f < t[i22].f ? i0++ : i22++];
      r = t[i0 != i1 && t[i0].f < t[i22].f ? i0++ : i22++];
      t[i1++] = { s: -1, f: l.f + r.f, l, r };
    }
    var maxSym = t2[0].s;
    for (var i2 = 1; i2 < s; ++i2) {
      if (t2[i2].s > maxSym)
        maxSym = t2[i2].s;
    }
    var tr = new u16(maxSym + 1);
    var mbt = ln(t[i1 - 1], tr, 0);
    if (mbt > mb) {
      var i2 = 0, dt = 0;
      var lft = mbt - mb, cst = 1 << lft;
      t2.sort(function(a, b) {
        return tr[b.s] - tr[a.s] || a.f - b.f;
      });
      for (; i2 < s; ++i2) {
        var i2_1 = t2[i2].s;
        if (tr[i2_1] > mb) {
          dt += cst - (1 << mbt - tr[i2_1]);
          tr[i2_1] = mb;
        } else
          break;
      }
      dt >>= lft;
      while (dt > 0) {
        var i2_2 = t2[i2].s;
        if (tr[i2_2] < mb)
          dt -= 1 << mb - tr[i2_2]++ - 1;
        else
          ++i2;
      }
      for (; i2 >= 0 && dt; --i2) {
        var i2_3 = t2[i2].s;
        if (tr[i2_3] == mb) {
          --tr[i2_3];
          ++dt;
        }
      }
      mbt = mb;
    }
    return { t: new u8(tr), l: mbt };
  };
  var ln = function(n, l, d) {
    return n.s == -1 ? Math.max(ln(n.l, l, d + 1), ln(n.r, l, d + 1)) : l[n.s] = d;
  };
  var lc = function(c) {
    var s = c.length;
    while (s && !c[--s])
      ;
    var cl = new u16(++s);
    var cli = 0, cln = c[0], cls = 1;
    var w = function(v) {
      cl[cli++] = v;
    };
    for (var i2 = 1; i2 <= s; ++i2) {
      if (c[i2] == cln && i2 != s)
        ++cls;
      else {
        if (!cln && cls > 2) {
          for (; cls > 138; cls -= 138)
            w(32754);
          if (cls > 2) {
            w(cls > 10 ? cls - 11 << 5 | 28690 : cls - 3 << 5 | 12305);
            cls = 0;
          }
        } else if (cls > 3) {
          w(cln), --cls;
          for (; cls > 6; cls -= 6)
            w(8304);
          if (cls > 2)
            w(cls - 3 << 5 | 8208), cls = 0;
        }
        while (cls--)
          w(cln);
        cls = 1;
        cln = c[i2];
      }
    }
    return { c: cl.subarray(0, cli), n: s };
  };
  var clen = function(cf, cl) {
    var l = 0;
    for (var i2 = 0; i2 < cl.length; ++i2)
      l += cf[i2] * cl[i2];
    return l;
  };
  var wfblk = function(out, pos, dat) {
    var s = dat.length;
    var o = shft(pos + 2);
    out[o] = s;
    out[o + 1] = s >> 8;
    out[o + 2] = out[o] ^ 255;
    out[o + 3] = out[o + 1] ^ 255;
    for (var i2 = 0; i2 < s; ++i2)
      out[o + i2 + 4] = dat[i2];
    return (o + 4 + s) * 8;
  };
  var wblk = function(dat, out, final, syms, lf, df, eb, li, bs, bl, p) {
    wbits(out, p++, final);
    ++lf[256];
    var _a2 = hTree(lf, 15), dlt = _a2.t, mlb = _a2.l;
    var _b2 = hTree(df, 15), ddt = _b2.t, mdb = _b2.l;
    var _c = lc(dlt), lclt = _c.c, nlc = _c.n;
    var _d = lc(ddt), lcdt = _d.c, ndc = _d.n;
    var lcfreq = new u16(19);
    for (var i2 = 0; i2 < lclt.length; ++i2)
      ++lcfreq[lclt[i2] & 31];
    for (var i2 = 0; i2 < lcdt.length; ++i2)
      ++lcfreq[lcdt[i2] & 31];
    var _e = hTree(lcfreq, 7), lct = _e.t, mlcb = _e.l;
    var nlcc = 19;
    for (; nlcc > 4 && !lct[clim[nlcc - 1]]; --nlcc)
      ;
    var flen = bl + 5 << 3;
    var ftlen = clen(lf, flt) + clen(df, fdt) + eb;
    var dtlen = clen(lf, dlt) + clen(df, ddt) + eb + 14 + 3 * nlcc + clen(lcfreq, lct) + 2 * lcfreq[16] + 3 * lcfreq[17] + 7 * lcfreq[18];
    if (bs >= 0 && flen <= ftlen && flen <= dtlen)
      return wfblk(out, p, dat.subarray(bs, bs + bl));
    var lm, ll, dm, dl;
    wbits(out, p, 1 + (dtlen < ftlen)), p += 2;
    if (dtlen < ftlen) {
      lm = hMap(dlt, mlb, 0), ll = dlt, dm = hMap(ddt, mdb, 0), dl = ddt;
      var llm = hMap(lct, mlcb, 0);
      wbits(out, p, nlc - 257);
      wbits(out, p + 5, ndc - 1);
      wbits(out, p + 10, nlcc - 4);
      p += 14;
      for (var i2 = 0; i2 < nlcc; ++i2)
        wbits(out, p + 3 * i2, lct[clim[i2]]);
      p += 3 * nlcc;
      var lcts = [lclt, lcdt];
      for (var it = 0; it < 2; ++it) {
        var clct = lcts[it];
        for (var i2 = 0; i2 < clct.length; ++i2) {
          var len = clct[i2] & 31;
          wbits(out, p, llm[len]), p += lct[len];
          if (len > 15)
            wbits(out, p, clct[i2] >> 5 & 127), p += clct[i2] >> 12;
        }
      }
    } else {
      lm = flm, ll = flt, dm = fdm, dl = fdt;
    }
    for (var i2 = 0; i2 < li; ++i2) {
      var sym = syms[i2];
      if (sym > 255) {
        var len = sym >> 18 & 31;
        wbits16(out, p, lm[len + 257]), p += ll[len + 257];
        if (len > 7)
          wbits(out, p, sym >> 23 & 31), p += fleb[len];
        var dst = sym & 31;
        wbits16(out, p, dm[dst]), p += dl[dst];
        if (dst > 3)
          wbits16(out, p, sym >> 5 & 8191), p += fdeb[dst];
      } else {
        wbits16(out, p, lm[sym]), p += ll[sym];
      }
    }
    wbits16(out, p, lm[256]);
    return p + ll[256];
  };
  var deo = /* @__PURE__ */ new i32([65540, 131080, 131088, 131104, 262176, 1048704, 1048832, 2114560, 2117632]);
  var et = /* @__PURE__ */ new u8(0);
  var dflt = function(dat, lvl, plvl, pre, post, st) {
    var s = st.z == null ? dat.length : st.z;
    var o = new u8(pre + s + 5 * (1 + Math.ceil(s / 7e3)) + post);
    var w = o.subarray(pre, o.length - post);
    var lst = st.l;
    var pos = (st.r || 0) & 7, wi = st.w || 0;
    if (lvl) {
      if (pos)
        w[0] = st.r >> 3;
      var opt = deo[lvl - 1];
      var n = opt >> 13, c = opt & 8191;
      var msk_1 = (1 << plvl) - 1;
      var prev = st.p || new u16(32768), head = st.h || new u16(msk_1 + 1);
      var bs1_1 = Math.ceil(plvl / 3), bs2_1 = 2 * bs1_1;
      var hsh = function(i3) {
        return (dat[i3] ^ dat[i3 + 1] << bs1_1 ^ dat[i3 + 2] << bs2_1) & msk_1;
      };
      var syms = new i32(25e3);
      var lf = new u16(288), df = new u16(32);
      var lc_1 = 0, eb = 0, i2 = st.i || 0, li = 0, bs = wi;
      for (; i2 + 2 < s; ++i2) {
        var hv = hsh(i2);
        var imod = i2 & 32767, pimod = head[hv];
        prev[imod] = pimod;
        head[hv] = imod;
        if (wi <= i2) {
          var rem = s - i2;
          if ((lc_1 > 7e3 || li > 24576) && (rem > 423 || !lst)) {
            pos = wblk(dat, w, 0, syms, lf, df, eb, li, bs, i2 - bs, pos);
            li = lc_1 = eb = 0, bs = i2;
            for (var j = 0; j < 286; ++j)
              lf[j] = 0;
            for (var j = 0; j < 30; ++j)
              df[j] = 0;
          }
          var l = 2, d = 0, ch_1 = c, dif = imod - pimod & 32767;
          if (rem > 2 && hv == hsh(i2 - dif)) {
            var maxn = Math.min(n, rem) - 1;
            var maxd = Math.min(32767, i2);
            var ml = Math.min(258, rem);
            while (dif <= maxd && --ch_1 && imod != pimod) {
              if (dat[i2 + l] == dat[i2 + l - dif]) {
                var nl = 0;
                for (; nl < ml && dat[i2 + nl] == dat[i2 + nl - dif]; ++nl)
                  ;
                if (nl > l) {
                  l = nl, d = dif;
                  if (nl > maxn)
                    break;
                  var mmd = Math.min(dif, nl - 2);
                  var md = 0;
                  for (var j = 0; j < mmd; ++j) {
                    var ti = i2 - dif + j & 32767;
                    var pti = prev[ti];
                    var cd = ti - pti & 32767;
                    if (cd > md)
                      md = cd, pimod = ti;
                  }
                }
              }
              imod = pimod, pimod = prev[imod];
              dif += imod - pimod & 32767;
            }
          }
          if (d) {
            syms[li++] = 268435456 | revfl[l] << 18 | revfd[d];
            var lin = revfl[l] & 31, din = revfd[d] & 31;
            eb += fleb[lin] + fdeb[din];
            ++lf[257 + lin];
            ++df[din];
            wi = i2 + l;
            ++lc_1;
          } else {
            syms[li++] = dat[i2];
            ++lf[dat[i2]];
          }
        }
      }
      for (i2 = Math.max(i2, wi); i2 < s; ++i2) {
        syms[li++] = dat[i2];
        ++lf[dat[i2]];
      }
      pos = wblk(dat, w, lst, syms, lf, df, eb, li, bs, i2 - bs, pos);
      if (!lst) {
        st.r = pos & 7 | w[pos / 8 | 0] << 3;
        pos -= 7;
        st.h = head, st.p = prev, st.i = i2;
      }
    } else {
      var z = Math.max(s, wi + lst);
      for (var i2 = wi; i2 < z; i2 += 65535) {
        var e = i2 + 65535;
        if (e >= s) {
          w[pos / 8 | 0] = lst;
          e = s;
        }
        pos = wfblk(w, pos + 1, dat.subarray(i2, e));
      }
      st.i = s;
    }
    return slc(o, 0, pre + shft(pos) + post);
  };
  var crct = /* @__PURE__ */ (function() {
    var t = new Int32Array(256);
    for (var i2 = 0; i2 < 256; ++i2) {
      var c = i2, k = 9;
      while (--k)
        c = (c & 1 && -306674912) ^ c >>> 1;
      t[i2] = c;
    }
    return t;
  })();
  var crc = function() {
    var c = -1;
    return {
      p: function(d) {
        var cr = c;
        for (var i2 = 0; i2 < d.length; ++i2)
          cr = crct[cr & 255 ^ d[i2]] ^ cr >>> 8;
        c = cr;
      },
      d: function() {
        return ~c;
      }
    };
  };
  var dopt = function(dat, opt, pre, post, st) {
    if (!st) {
      st = { l: 1 };
      if (opt.dictionary) {
        var dict = opt.dictionary.subarray(-32768);
        var newDat = new u8(dict.length + dat.length);
        newDat.set(dict);
        newDat.set(dat, dict.length);
        dat = newDat;
        st.w = dict.length;
      }
    }
    return dflt(dat, opt.level == null ? 6 : opt.level, opt.mem == null ? st.l ? Math.ceil(Math.max(8, Math.min(13, Math.log(dat.length))) * 1.5) : 20 : 12 + opt.mem, pre, post, st);
  };
  var mrg = function(a, b) {
    var o = {};
    for (var k in a)
      o[k] = a[k];
    for (var k in b)
      o[k] = b[k];
    return o;
  };
  var wbytes = function(d, b, v) {
    for (; v; ++b)
      d[b] = v, v >>>= 8;
  };
  var wbytes8 = function(d, b, v) {
    for (; v; ++b)
      v -= d[b] = v % 256, v /= 256;
  };
  function deflateSync(data, opts) {
    return dopt(data, opts || {}, 0, 0);
  }
  var fltn = function(d, p, t, o) {
    for (var k in d) {
      var val = d[k], n = p + k, op = o;
      if (Array.isArray(val))
        op = mrg(o, val[1]), val = val[0];
      if (ArrayBuffer.isView(val))
        t[n] = [val, op];
      else {
        t[n += "/"] = [new u8(0), op];
        fltn(val, n, t, o);
      }
    }
  };
  var te = typeof TextEncoder != "undefined" && /* @__PURE__ */ new TextEncoder();
  var td = typeof TextDecoder != "undefined" && /* @__PURE__ */ new TextDecoder();
  var tds = 0;
  try {
    td.decode(et, { stream: true });
    tds = 1;
  } catch (e) {
  }
  function strToU8(str, latin1) {
    if (latin1) {
      var ar_1 = new u8(str.length);
      for (var i2 = 0; i2 < str.length; ++i2)
        ar_1[i2] = str.charCodeAt(i2);
      return ar_1;
    }
    if (te)
      return te.encode(str);
    var l = str.length;
    var ar = new u8(str.length + (str.length >> 1));
    var ai = 0;
    var w = function(v) {
      ar[ai++] = v;
    };
    for (var i2 = 0; i2 < l; ++i2) {
      if (ai + 5 > ar.length) {
        var n = new u8(ai + 8 + (l - i2 << 1));
        n.set(ar);
        ar = n;
      }
      var c = str.charCodeAt(i2);
      if (c < 128 || latin1)
        w(c);
      else if (c < 2048)
        w(192 | c >> 6), w(128 | c & 63);
      else if (c > 55295 && c < 57344)
        c = 65536 + ((c & 1023) << 10) | str.charCodeAt(++i2) & 1023, w(240 | c >> 18), w(128 | c >> 12 & 63), w(128 | c >> 6 & 63), w(128 | c & 63);
      else
        w(224 | c >> 12), w(128 | c >> 6 & 63), w(128 | c & 63);
    }
    return slc(ar, 0, ai);
  }
  var exfl = function(ex) {
    var le = 0;
    if (ex) {
      for (var k in ex) {
        var l = ex[k].length;
        le += l + 4;
      }
    }
    if (le > 65535)
      err(9);
    return le;
  };
  var z64es = function(su, sc, lh) {
    return Math.max(su, sc, lh) > 4294967295 ? lh < 0 ? 20 : 28 : 0;
  };
  var wzh = function(d, b, f, fn, u, c, ce, co) {
    var fl2 = fn.length, col = co && co.length;
    var ex = f.extra, su = f.size;
    if (ex && ex[1])
      err(9);
    wbytes(d, b, ce >= 0 ? 33639248 : 67324752), b += 4;
    if (ce >= 0)
      d[b++] = 20, d[b++] = f.os;
    d[b] = 20, b += 2;
    d[b++] = f.flag << 1 | (c < 0 && 8), d[b++] = u && 8;
    d[b++] = f.compression, d[b++] = f.compression >> 8;
    var dt = new Date(f.mtime == null ? Date.now() : f.mtime), y = dt.getFullYear() - 1980;
    if (y < 0 || y > 119)
      err(10);
    wbytes(d, b, y << 25 | dt.getMonth() + 1 << 21 | dt.getDate() << 16 | dt.getHours() << 11 | dt.getMinutes() << 5 | dt.getSeconds() >> 1), b += 4;
    if (c >= 0) {
      var z64s = z64es(su, c, ce);
      if (z64s) {
        var z64e = new u8(z64s - 4);
        ex = mrg(ex || {}, { 1: z64e });
        wbytes8(z64e, 0, su);
        wbytes8(z64e, 8, c);
        if (ce >= 0) {
          wbytes8(z64e, 16, ce);
          ce = 4294967295;
        }
        su = c = 4294967295;
      }
      wbytes(d, b, f.crc);
      wbytes(d, b + 4, c);
      wbytes(d, b + 8, su);
    }
    wbytes(d, b + 12, fl2);
    wbytes(d, b + 14, exfl(ex)), b += 16;
    if (ce >= 0) {
      wbytes(d, b, col);
      wbytes(d, b + 6, f.attrs);
      wbytes(d, b + 10, ce), b += 14;
    }
    d.set(fn, b);
    b += fl2;
    for (var k in ex) {
      var exf = ex[k], l = exf.length;
      wbytes(d, b, +k);
      wbytes(d, b + 2, l);
      d.set(exf, b + 4), b += 4 + l;
    }
    if (col)
      d.set(co, b), b += col;
    return b;
  };
  var zfl = function(c, e) {
    return c > 65535 || e > 4294967295 ? 98 : 22;
  };
  var wzf = function(o, b, p, c, d, e) {
    if (c > 65535 || e > 4294967295) {
      wbytes(o, b, 101075792);
      o[b + 4] = 44;
      o[b + 12] = o[b + 14] = 45;
      wbytes8(o, b + 24, c);
      wbytes8(o, b + 32, c);
      wbytes8(o, b + 40, d);
      wbytes8(o, b + 48, e);
      wbytes(o, b + 56, 117853008);
      wbytes8(o, b + 64, b + p);
      o[b + 72] = 1;
      c = 65535, d = e = 4294967295, b += 76;
    }
    wbytes(o, b, 101010256);
    wbytes(o, b + 8, c);
    wbytes(o, b + 10, c);
    wbytes(o, b + 12, d);
    wbytes(o, b + 16, e);
  };
  function zipSync(data, opts) {
    if (!opts)
      opts = {};
    var r = /* @__PURE__ */ Object.create(null);
    var files = [];
    fltn(data, "", r, opts);
    var o = 0;
    var tot = 0;
    for (var fn in r) {
      var _a2 = r[fn], file = _a2[0], p = _a2[1];
      var compression = p.level == 0 ? 0 : 8;
      var f = strToU8(fn), s = f.length;
      var com = p.comment, m = com && strToU8(com), ms = m ? m.length : 0;
      var exl = exfl(p.extra);
      if (s > 65535)
        err(11);
      if (ms > 65535)
        err(15);
      var d = compression ? deflateSync(file, p) : file, l = d.length;
      var c = crc();
      c.p(file);
      files.push(mrg(p, {
        size: file.length,
        crc: c.d(),
        c: d,
        f,
        m,
        u: s != fn.length || m && com.length != ms,
        o,
        compression
      }));
      var linc = 30 + s + exl + z64es(file.length, l, -1) + l;
      tot += linc + 46 + s + exl + z64es(file.length, l, o) + ms;
      o += linc;
    }
    var out = new u8(tot + zfl(files.length, o)), oe = o, cdl = tot - o;
    for (var i2 = 0; i2 < files.length; ++i2) {
      var f = files[i2];
      out.set(f.c, wzh(out, f.o, f, f.f, f.u, f.c.length, -1));
      o = wzh(out, o, f, f.f, f.u, f.c.length, f.o, f.m);
    }
    wzf(out, o, 0, files.length, cdl, oe);
    return out;
  }

  // src/exporters/download.js
  var columns = ["date", "payerPayee", "description", "outgoing", "incoming", "balance", "classification", "remarks"];
  var headers = ["Date", "Payer/Payee", "Description", "Withdrawal", "Deposit", "Balance", "Internal Classification", "Remarks"];
  var money2 = new Intl.NumberFormat("en-SG", {
    useGrouping: true,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });
  function formatMoney(value) {
    return money2.format(value);
  }
  function accountSuffix(statement) {
    const digits2 = String(statement.accountNumber || "").replace(/\D/g, "");
    return digits2.length > 4 ? digits2.slice(-4) : "XXXX";
  }
  var start = (s) => {
    var _a2;
    return dayKey((_a2 = s.statementPeriod) == null ? void 0 : _a2.start);
  };
  var end = (s) => {
    var _a2;
    return dayKey((_a2 = s.statementPeriod) == null ? void 0 : _a2.end);
  };
  var month = (s) => {
    var _a2;
    return (end(s) || dayKey((_a2 = s.transactions.at(-1)) == null ? void 0 : _a2.date) || start(s)).slice(0, 7) || "UNDATED";
  };
  var identity = (s) => JSON.stringify([s.bank, s.accountNumber, s.currency]);
  var cents = (value) => Math.round(value * 100);
  function breakReason(previous, current) {
    if (!/^\d{5,}$/.test(current.accountNumber)) return "Account unverified";
    for (const s of [previous, current]) {
      if (!s.balanceCheck.passed) return "Balance check failed";
      if (!start(s) || !end(s) || start(s) > end(s) || s.transactions.some((t) => dayKey(t.date) < start(s) || dayKey(t.date) > end(s))) return "Period unverified";
    }
    if (start(current) <= end(previous)) return "Overlapping periods";
    const day = 864e5;
    const missingStart = Date.parse(end(previous)) + day;
    const next = Date.parse(start(current));
    if (next > missingStart) {
      const iso = (time) => new Date(time).toISOString().slice(0, 10);
      return "Gap: " + iso(missingStart) + " to " + iso(next - day);
    }
    if (!Number.isFinite(previous.closingBalance) || !Number.isFinite(current.openingBalance) || cents(previous.closingBalance) !== cents(current.openingBalance)) return "Balances do not connect";
    return "";
  }
  function planBatch(input) {
    const groups = /* @__PURE__ */ new Map(), tabs = [], duplicates = [], seen = /* @__PURE__ */ new Set();
    for (const s of input) {
      const key = identity(s);
      const fingerprint = JSON.stringify([key, start(s), end(s), s.openingBalance, s.closingBalance, s.transactions]);
      if (s.accountNumber && start(s) && end(s) && s.balanceCheck.passed) {
        if (seen.has(fingerprint)) {
          duplicates.push(s);
          continue;
        }
        seen.add(fingerprint);
      }
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(s);
    }
    const used = /* @__PURE__ */ new Set();
    for (const group of groups.values()) {
      group.sort((a, b) => start(a).localeCompare(start(b)) || end(a).localeCompare(end(b)));
      const first = group[0];
      const base = [first.bank, accountSuffix(first), first.currency].join(" ");
      const reasons = group.map((s, i2) => i2 ? breakReason(group[i2 - 1], s) : "");
      const split2 = reasons.some(Boolean);
      for (const [index, statements] of (split2 ? group.map((s) => [s]) : [group]).entries()) {
        const reason = reasons[index];
        const label = split2 ? base + " " + month(statements[0]) : base;
        let name = label.slice(0, 31);
        for (let n = 2; used.has(name); n++) {
          const suffix = " (" + n + ")";
          name = label.slice(0, 31 - suffix.length) + suffix;
        }
        used.add(name);
        const continuity = reason || (index ? "Continuous" : group.length > 1 ? "Start" : "Single");
        tabs.push({ name, statements, reason, continuity: split2 ? continuity : "Continuous" });
      }
    }
    return { tabs, duplicates, statements: tabs.flatMap((tab) => tab.statements) };
  }
  function downloadName(statements) {
    const first = statements[0];
    const months2 = statements.map(month).sort();
    const range = months2[0] === months2.at(-1) ? months2[0] : months2[0] + "_to_" + months2.at(-1);
    const same = statements.every((s) => s.bank === first.bank && s.accountNumber === first.accountNumber);
    const currency = statements.every((s) => s.currency === first.currency) ? first.currency : "MULTI";
    return [range, ...same ? [first.bank, accountSuffix(first)] : ["MULTI-ACCOUNT"], currency].join("_");
  }
  function previewData(statements) {
    const rows = [];
    let count = 0;
    const { tabs } = planBatch(statements);
    for (const tab of tabs) for (const statement of tab.statements) {
      count += statement.transactions.length;
      if (rows.length >= 10) continue;
      const sample = { ...statement, transactions: statement.transactions.slice(0, 10 - rows.length) };
      rows.push(...toRows(sample, {
        includeHeaders: false,
        columns: ["date", "payerPayee", "description", "outgoing", "incoming", "balance"]
      }).map(([date, ...rest]) => [date, tab.name, ...rest]));
    }
    return { rows, count, tabCount: tabs.length };
  }
  function downloadCSV(input) {
    const { statements, tabs } = planBatch(input);
    const base = downloadName(statements);
    const csv = (tab) => headers.join(",") + "\r\n" + toCSV(tab.statements, { columns, includeHeaders: false, escapeFormulas: true });
    if (tabs.length === 1) {
      return { name: base + ".csv", type: "text/csv;charset=utf-8", data: csv(tabs[0]) };
    }
    const files = Object.fromEntries(tabs.map((tab) => [tab.name + ".csv", strToU8(csv(tab))]));
    return { name: base + ".zip", type: "application/zip", data: zipSync(files, { level: 1 }) };
  }
  function downloadWorkbook(input, xlsx) {
    var _a2, _b2;
    const book = xlsx.utils.book_new();
    const { tabs, statements } = planBatch(input);
    const summary = [["Worksheet", "Start", "End", "Opening", "Withdrawals", "Deposits", "Closing", "Balance Check", "Continuity"]];
    function append(name, rows, widths, amounts) {
      const sheet = xlsx.utils.aoa_to_sheet(rows);
      sheet["!cols"] = widths.map((wch) => ({ wch }));
      sheet["!autofilter"] = { ref: sheet["!ref"] };
      for (let i2 = 2; i2 <= rows.length; i2++) {
        for (const column of amounts) {
          const cell = sheet[column + i2];
          if ((cell == null ? void 0 : cell.t) === "n") {
            cell.z = "#,##0.00";
            const width = sheet["!cols"][column.charCodeAt(0) - 65];
            width.wch = Math.max(width.wch, formatMoney(cell.v).length + 4);
          }
        }
      }
      xlsx.utils.book_append_sheet(book, sheet, name);
      return sheet;
    }
    if (statements.length > 1 || ((_a2 = statements[0]) == null ? void 0 : _a2.noActivity)) {
      for (const tab of tabs) for (const s of tab.statements) {
        const total = (field) => s.transactions.reduce((sum, t) => sum + cents(t[field] || 0), 0) / 100;
        summary.push([
          tab.name,
          start(s),
          end(s),
          s.openingBalance,
          total("outgoing"),
          total("incoming"),
          s.closingBalance,
          s.noActivity ? "Passed (inactive)" : s.balanceCheck.passed ? "Passed" : "Failed",
          tab.continuity
        ]);
      }
      append("Summary", summary, [33, 15, 15, 17, 17, 17, 17, 19, 36], "DEFG");
    }
    for (const tab of tabs) {
      const rows = toRows(tab.statements, { columns, includeHeaders: false });
      for (const row of rows) if (row[0]) row[0] = Date.parse(row[0] + "T00:00:00Z") / 864e5 + 25569;
      const sheet = append(tab.name, [headers, ...rows], [16, 30, 55, 17, 17, 17, 28, 40], "DEF");
      for (let i2 = 2; i2 <= rows.length + 1; i2++) if (((_b2 = sheet["A" + i2]) == null ? void 0 : _b2.t) === "n") sheet["A" + i2].z = "dd mmm yyyy";
    }
    return book;
  }

  // src/extractors/browser-ocr.js
  var assetsPromise;
  function loadAssets() {
    assetsPromise != null ? assetsPromise : assetsPromise = new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = new URL("statement-ocr.js", document.baseURI).href;
      script.onload = () => {
        script.remove();
        const { Tesseract, StatementOcrWorker } = globalThis;
        if ((Tesseract == null ? void 0 : Tesseract.createWorker) && StatementOcrWorker) resolve({ Tesseract, workerSource: StatementOcrWorker });
        else reject(new Error("OCR assets were incomplete."));
      };
      script.onerror = () => {
        script.remove();
        reject(new Error("OCR assets could not load."));
      };
      document.head.append(script);
    }).catch((error) => {
      assetsPromise = void 0;
      throw error;
    });
    return assetsPromise;
  }
  async function startWorker() {
    const { Tesseract, workerSource } = await loadAssets();
    const url = URL.createObjectURL(new Blob([workerSource], { type: "application/javascript" }));
    try {
      let timeout;
      let expired = false;
      const failure = new Promise((_, reject) => {
        timeout = setTimeout(() => {
          expired = true;
          reject(new Error("OCR startup timed out."));
        }, 6e4);
      });
      try {
        const starting = Tesseract.createWorker("eng", Tesseract.OEM.LSTM_ONLY, {
          workerPath: url,
          workerBlobURL: false,
          langPath: "statement-model:",
          cacheMethod: "none",
          errorHandler() {
          }
        });
        starting.then((created) => {
          if (expired) return created.terminate();
        }, () => {
        });
        return await Promise.race([starting, failure]);
      } finally {
        clearTimeout(timeout);
      }
    } finally {
      URL.revokeObjectURL(url);
    }
  }
  function scanPageText(blocks) {
    var _a2, _b2;
    const items = [];
    for (const block of blocks != null ? blocks : []) {
      for (const paragraph of block.paragraphs) {
        for (const line of paragraph.lines) {
          const y = -((_b2 = (_a2 = line.baseline) == null ? void 0 : _a2.y0) != null ? _b2 : line.bbox.y1);
          const height = line.bbox.y1 - line.bbox.y0;
          for (const { text, bbox } of line.words) {
            items.push({
              str: text + " ",
              transform: [1, 0, 0, 1, bbox.x0, y],
              width: bbox.x1 - bbox.x0,
              height
            });
          }
        }
      }
    }
    return pageText(items).replace(/^(\d{1,2})(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)(?=\s)/gim, "$1 $2");
  }
  function createScanReader() {
    let worker;
    return {
      async recognize(page) {
        try {
          worker != null ? worker : worker = await startWorker();
        } catch {
          throw new ScanReadError("Could not load local OCR. Reconnect and try again, or use a PDF with selectable text.");
        }
        const canvas = document.createElement("canvas");
        try {
          const size = page.getViewport({ scale: 1 });
          const scale = Math.min(
            3,
            4096 / Math.max(size.width, size.height),
            Math.sqrt(8e6 / (size.width * size.height))
          );
          const viewport = page.getViewport({ scale });
          canvas.width = Math.ceil(viewport.width);
          canvas.height = Math.ceil(viewport.height);
          await page.render({ canvasContext: canvas.getContext("2d"), viewport, annotationMode: 0 }).promise;
          const image = await new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
          if (!image) throw new Error("Could not rasterize the PDF page.");
          const { data } = await worker.recognize(image, { rotateAuto: true }, { blocks: true });
          const text = scanPageText(data.blocks);
          if (text.trim()) return text;
          throw new Error("No text recognized.");
        } catch {
          throw new ScanReadError("Could not read a scanned page. Try a clearer scan or a PDF with selectable text.");
        } finally {
          canvas.width = canvas.height = 0;
        }
      },
      async close() {
        await (worker == null ? void 0 : worker.terminate());
      }
    };
  }
  var ScanReadError = class extends Error {
    constructor() {
      super(...arguments);
      __publicField(this, "name", "ScanReadError");
    }
  };
  return __toCommonJS(stdin_exports);
})();

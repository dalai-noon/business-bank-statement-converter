var BankStatementParser = (() => {
  var __defProp = Object.defineProperty;
  var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
  var __getOwnPropNames = Object.getOwnPropertyNames;
  var __hasOwnProp = Object.prototype.hasOwnProperty;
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
    downloadCSV: () => downloadCSV,
    downloadName: () => downloadName,
    downloadWorkbook: () => downloadWorkbook,
    extractPdfText: () => extractPdfText,
    formatMoney: () => formatMoney,
    pageText: () => pageText,
    parseStatement: () => parseStatement,
    parseStatements: () => parseStatements,
    pickParser: () => pickParser,
    prepareFixtureText: () => prepareFixtureText,
    previewData: () => previewData,
    registerParser: () => registerParser,
    splitCurrencySections: () => splitCurrencySections,
    toCSV: () => toCSV,
    toRows: () => toRows,
    validateStatementBalance: () => validateStatementBalance
  });

  // src/core/balanceCheck.js
  function validateStatementBalance(statement, tolerance) {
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
    if (!txns.length) {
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
    txns.forEach(function(t, i) {
      const incoming = Number(t.incoming || 0);
      const outgoing = Number(t.outgoing || 0);
      if (zeroAmountRow === null && incoming === 0 && outgoing === 0) zeroAmountRow = i + 1;
      totalDebit += outgoing;
      totalCredit += incoming;
      if (/INTEREST\s+EARNED/i.test(String(t.description || ""))) totalInterest += incoming;
      running = Math.round((running + incoming - outgoing) * 100) / 100;
      if (warningRow === null && t.parseWarning) warningRow = i + 1;
      if (t.balance !== null && t.balance !== void 0) {
        if (breakRow === null && Math.abs(t.balance - running) > tol) breakRow = i + 1;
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
    let [day, month, year] = input.trim().split(/[-\s/]+/);
    if (day.length === 4) [day, year] = [year, day];
    const index = /^\d+$/.test(month) ? Number(month) - 1 : months.indexOf(month.slice(0, 3).toUpperCase());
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
    for (let i = 0; i < key.length; i++) {
      a = Math.imul(a ^ key.charCodeAt(i), 16777619);
      b = Math.imul(b, 33) ^ key.charCodeAt(i);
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
    var _a, _b;
    const sections = (_b = (_a = parser.splitCurrencySections) == null ? void 0 : _a.call(parser, text)) != null ? _b : splitCurrencySections(text);
    const results = [];
    for (const section of sections) {
      const statement = parser.parseSection ? parser.parseSection(section.text, text, section.currency) : parser.parse(section.text);
      statement.currency = section.currency;
      const counts = /* @__PURE__ */ new Map();
      for (const row of statement.transactions) {
        const date = dayKey(row.date);
        const index = counts.get(date) || 0;
        row.txId = transactionId(statement, row, index);
        counts.set(date, index + 1);
      }
      statement.balanceCheck = validateStatementBalance(statement);
      if (!includeZeroBalances && !statement.transactions.length && statement.openingBalance === 0 && statement.closingBalance === 0) continue;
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
    var _a, _b;
    const lines = section.split(/\r?\n/);
    const result = [];
    const pages = fullText.split(/\r?\n/);
    const first = pages.findIndex((line) => periodHeader.test(line));
    if (first < 0) return section;
    const prefix = pages[first].replace(periodHeader, "").trim();
    const preceding = (_a = pages[first - 1]) == null ? void 0 : _a.trim();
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
      if (holder && !line.replace(periodHeader, "").trim() && ((_b = result[result.length - 1]) == null ? void 0 : _b.trim()) === holder) {
        result.pop();
      }
    }
    return result.join("\n");
  }
  var ParserAnext = {
    BANK_NAME: "ANEXT",
    _DATE: "\\d{1,2}[\\s-]+[A-Za-z]{3,9}[\\s-]+\\d{4}",
    // "01 May 2026"
    _AMOUNT: /^(-|[\d,]+\.\d{2})$/,
    detect: function(text) {
      return /ANEXT/i.test(text) && /Account Statement/i.test(text) && /Balance Brought Forward|Account Summary|Daily\s+Balance|Opening Balance/i.test(text);
    },
    parse: function(text) {
      return this.parseSection(primarySection(text), text);
    },
    parseSection: function(section, text = section) {
      const accountNumber = this._extractAccountNumber(text);
      const period2 = this._extractStatementPeriod(text);
      section = withoutPeriodHeaders(section, text);
      const isNew = /Account Summary|Daily\s+Balance|Total Debit|Total Credit/i.test(section);
      const res = isNew ? this._extractNewFormat(section) : this._extractTransactions(section);
      let closingBalance = res.closingBalance !== void 0 && res.closingBalance !== null ? res.closingBalance : null;
      if (!isNew && closingBalance === null) {
        for (let i = res.transactions.length - 1; i >= 0; i--) {
          if (res.transactions[i].balance !== null) {
            closingBalance = res.transactions[i].balance;
            break;
          }
        }
      }
      const carried = section.match(/(?:Balance Carried Forward|Closing Balance)\s+([\d,]+\.\d{2})/i);
      if (carried) closingBalance = toNumber(carried[1]);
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
      const AMT = /^(-|[\d,]+\.\d{2})$/;
      const dateHead = new RegExp("^(" + this._DATE + ")\\s+(.*)$");
      let openingBalance = null, closingBalance = null;
      const statementTotals = { debit: null, credit: null, interest: null };
      const om = sectionText.match(/Opening Balance\s+([\d,]+\.\d{2})/i);
      if (om) openingBalance = this._toNumber(om[1]);
      const cm = sectionText.match(/Closing Balance\s+([\d,]+\.\d{2})/i);
      if (cm) closingBalance = this._toNumber(cm[1]);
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
        var _a;
        if (!tx || value === "-" || value == null) return;
        const key = (_a = tx.date) == null ? void 0 : _a.getTime();
        const amount2 = toNumber(value);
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
        const toks = line.split(/\s+/).filter(function(x) {
          return x.length;
        });
        const allAmt = toks.length > 0 && toks.every(function(x) {
          return AMT.test(x);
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
        var _a, _b, _c, _d;
        const a = t.amounts || [];
        const debit = a[0], credit = a[1];
        const desc = t.description;
        const day = (_a = t.date) == null ? void 0 : _a.getTime();
        const lastOfDay = day !== ((_c = (_b = transactions[index + 1]) == null ? void 0 : _b.date) == null ? void 0 : _c.getTime());
        return {
          date: t.date,
          description: desc,
          outgoing: debit && debit !== "-" ? self._toNumber(debit) : null,
          incoming: credit && credit !== "-" ? self._toNumber(credit) : null,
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
      const om = s.match(/Opening Balance\s+([\d,]+\.\d{2})/i) || s.match(/Balance Brought Forward\s+([\d,]+\.\d{2})/i);
      if (om) openingBalance = this._toNumber(om[1]);
      s = s.replace(/Balance Carried Forward\s+[\d,]+\.\d{2}/gi, " ");
      s = s.replace(/Account Summary/gi, " ");
      s = s.replace(/of which Interest Earned\s+[\d,]+\.\d{2}/gi, " ");
      s = s.replace(/Opening Balance\s+[\d,]+\.\d{2}/gi, " ");
      s = s.replace(/Closing Balance\s+[\d,]+\.\d{2}/gi, " ");
      s = s.replace(/Total Debit\s+[\d,]+\.\d{2}/gi, " ");
      s = s.replace(/Total Credit\s+[\d,]+\.\d{2}/gi, " ");
      s = s.replace(new RegExp("(" + this._DATE + "\\s+)?Balance Brought Forward\\s+[\\d,]+\\.\\d{2}", "gi"), " ");
      s = s.replace(/Total\s+[\d,]+\.\d{2}/gi, " ");
      const dates = s.match(new RegExp(this._DATE, "g")) || [];
      const chunks = s.split(new RegExp(this._DATE));
      const amtTokens = s.split(/\s+/).filter(function(t) {
        return self._AMOUNT.test(t);
      });
      const triples = [];
      for (let i = 0; i + 3 <= amtTokens.length; i += 3) {
        triples.push([amtTokens[i], amtTokens[i + 1], amtTokens[i + 2]]);
      }
      const n = Math.min(dates.length, triples.length);
      const transactions = [];
      for (let i = 0; i < n; i++) {
        const date = this._parseAnextDate(dates[i].trim());
        const desc = (chunks[i + 1] || "").split(/\s+/).filter(function(t) {
          return t.length > 0 && !self._AMOUNT.test(t);
        }).join(" ").trim();
        const debit = triples[i][0], credit = triples[i][1], balance = triples[i][2];
        transactions.push({
          date,
          description: desc,
          outgoing: debit === "-" ? null : this._toNumber(debit),
          incoming: credit === "-" ? null : this._toNumber(credit),
          balance: this._toNumber(balance),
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
  var ParserDbs = {
    BANK_NAME: "DBS",
    _DATE: "\\d{1,2}-[A-Za-z]{3}-\\d{2,4}",
    // "04-May-26" or "01-May-2026"
    _AMOUNT: /^[\d,]+\.\d{2}$/,
    detect: function(text) {
      return /DBS\s*Bank/i.test(text) && /Account Statement/i.test(text) && /Balance Brought Forward|Withdrawal\s+Deposit\s+Balance/i.test(text);
    },
    parse: function(text) {
      return this.parseSection(primarySection(text), text);
    },
    parseSection: function(section, text = section) {
      const accountNumber = this._extractAccountNumber(text);
      const period2 = this._extractStatementPeriod(text);
      const res = this._extractTransactions(section);
      let closingBalance = null;
      for (let i = res.transactions.length - 1; i >= 0; i--) {
        if (res.transactions[i].balance !== null) {
          closingBalance = res.transactions[i].balance;
          break;
        }
      }
      const carried = section.match(/(?:Balance Carried Forward|Closing Balance)\s+([\d,]+\.\d{2})/i);
      if (carried) closingBalance = toNumber(carried[1]);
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
      const dateRe = new RegExp("^(" + this._DATE + ")\\s+(.*)$");
      const twoDateRe = new RegExp("^(" + this._DATE + ")\\s+(" + this._DATE + ")\\s+(.*)$");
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
          const m = line.match(/([\d,]+\.\d{2})/);
          if (m) openingBalance = self._toNumber(m[1]);
          return;
        }
        const two = line.match(twoDateRe);
        if (two) {
          const amts = two[3].match(/[\d,]+\.\d{2}/g) || [];
          const balance = amts.length ? self._toNumber(amts[amts.length - 1]) : null;
          const desc = two[3].replace(/[\d,]+\.\d{2}/g, " ").replace(/\s+/g, " ").trim();
          entries.push({
            date: self._parseDate(two[1]),
            descTokens: [desc],
            printedAmount: amts.length > 1 ? self._toNumber(amts[amts.length - 2]) : null
          });
          if (balance !== null) balances.push(balance);
          return;
        }
        const one = line.match(dateRe);
        if (one) {
          const rest = one[2].trim();
          if (self._AMOUNT.test(rest)) {
            balances.push(self._toNumber(rest));
            return;
          }
          const printed = rest.match(/([\d,]+\.\d{2})\s*$/);
          const desc = rest.replace(/[\d,]+\.\d{2}\s*$/, "").replace(/\s+/g, " ").trim();
          entries.push({
            date: self._parseDate(one[1]),
            descTokens: [desc],
            printedAmount: printed ? self._toNumber(printed[1]) : null
          });
          return;
        }
        if (entries.length) entries[entries.length - 1].descTokens.push(line);
      });
      const transactions = [];
      const n = Math.min(entries.length, balances.length);
      let prev = openingBalance !== null ? openingBalance : 0;
      for (let i = 0; i < n; i++) {
        const balance = balances[i];
        const delta = Math.round((balance - prev) * 100) / 100;
        const incoming = delta > 0;
        const amount2 = Math.abs(delta);
        const description = entries[i].descTokens.join(" ").replace(/\s+/g, " ").trim();
        const transaction2 = {
          date: entries[i].date,
          description,
          outgoing: incoming ? null : amount2,
          incoming: incoming ? amount2 : null,
          balance,
          payerPayee: this._extractCounterparty(description),
          printedAmount: entries[i].printedAmount
        };
        if (amount2 === 0) {
          transaction2.parseWarning = "Zero-value financial transaction";
        } else if (entries[i].printedAmount !== null && Math.abs(entries[i].printedAmount - amount2) >= 5e-3) {
          transaction2.parseWarning = "Printed amount " + entries[i].printedAmount.toFixed(2) + " does not match running-balance movement " + amount2.toFixed(2);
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
  var amount = String.raw`((?:\d{1,3}(?:,\d{3})+|\d+)\.\d{2})`;
  var opening = new RegExp("^\\d{1,2} [a-z]{3} Balance B/F " + amount + "$", "i");
  var transaction = new RegExp("^(\\d{1,2} [a-z]{3}) (.+) " + amount + " " + amount + "$", "i");
  var totals = new RegExp("^Total " + [amount, amount, amount].join(" ") + "$", "i");
  function statementDate(value, start, end) {
    if (!start || !end) return null;
    const date = parseDate(value + " " + start.getFullYear());
    if (!date || date.getDate() !== parseInt(value, 10)) return null;
    if (date < start) date.setFullYear(end.getFullYear());
    return date >= start && date <= end ? date : null;
  }
  var ParserUob = {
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
      text = normalizeHeadings(text);
      const lines = text.split(/\r?\n/).map((line) => line.trim().replace(/\s+/g, " ")).filter(Boolean);
      const period2 = lines.join(" ").match(/\bPeriod\s*:?\s*(\d{1,2} [a-z]{3} \d{4}) to (\d{1,2} [a-z]{3} \d{4})/i);
      const start = period2 && parseDate(period2[1]);
      const end = period2 && parseDate(period2[2]);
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
          if (previous !== null && previous !== toNumber(first[1])) invalid = true;
          previous = toNumber(first[1]);
          if (openingBalance === null) openingBalance = previous;
          continue;
        }
        const summary = line.match(totals);
        if (summary) {
          if (statementTotals) invalid = true;
          statementTotals = { debit: toNumber(summary[1]), credit: toNumber(summary[2]) };
          closingBalance = toNumber(summary[3]);
          state = "overview";
          continue;
        }
        const match = line.match(transaction);
        if (match) {
          const date = statementDate(match[1], start, end);
          const printedAmount = toNumber(match[3]);
          const balance = toNumber(match[4]);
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
        statementPeriod: { start, end },
        openingBalance,
        closingBalance,
        transactions,
        statementTotals
      };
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
  var money = "((?:\\d{1,3}(?:,\\d{3})+|\\d+)\\.\\d{2})";
  var opening2 = new RegExp("^Balance B/F " + money + "$", "i");
  var closing = new RegExp("^Balance C/F " + money + "$", "i");
  var totals2 = new RegExp("^Total Withdrawals/Deposits " + money + " " + money + "$", "i");
  var detail = new RegExp("^(\\d{1,2} [a-z]{3}) \\d{1,2} [a-z]{3} (.+) " + money + " " + money + "$", "i");
  function checkedDate(value) {
    const date = parseDate(value);
    if (!date || date.getDate() !== parseInt(value, 10)) throw new Error("Invalid OCBC date.");
    return date;
  }
  var ParserOcbc = {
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
      text = normalizeHeadings2(text).replace(/^Business Growth Account[ \t]*\r?\n[ \t]*(?=\d{1,2} [a-z]{3} \d{4} to )/gim, "Business Growth Account ").replace(/^Date Date Description Cheque\s+Withdrawal Deposit Balance\s*$/gim, "Date Date Description Cheque Withdrawal Deposit Balance");
      const transactions = [];
      let start, end, accountNumber, pagePeriod, pageAccount;
      let openingBalance = null, closingBalance = null, statementTotals = null;
      let previous = null, state = "header";
      for (const raw of text.split(/\r?\n/)) {
        const line = raw.trim().replace(/\s+/g, " ");
        if (!line) continue;
        const range = line.match(period);
        if (range) {
          const from = checkedDate(range[1]), to = checkedDate(range[2]);
          if (from > to || start && (+start !== +from || +end !== +to)) {
            throw new Error("Inconsistent OCBC statement periods.");
          }
          start = from;
          end = to;
          pagePeriod = true;
          state = "header";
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
          if (!pageAccount || !pagePeriod || closingBalance !== null) {
            throw new Error("Missing or unexpected OCBC page header.");
          }
          pageAccount = pagePeriod = false;
          state = "rows";
          continue;
        }
        if (state === "header") continue;
        if (state === "summary") {
          const summary = line.match(totals2);
          if (!summary) throw new Error("Missing OCBC withdrawal/deposit totals.");
          statementTotals = { debit: toNumber(summary[1]), credit: toNumber(summary[2]) };
          state = "header";
          continue;
        }
        if (/^(?:Please |Deposit Insurance|OCBC Bank|Page \d+ of )/i.test(line)) {
          state = "header";
          continue;
        }
        const first = line.match(opening2);
        if (first) {
          if (previous !== null) throw new Error("Duplicate OCBC opening balance.");
          previous = openingBalance = toNumber(first[1]);
          continue;
        }
        const last = line.match(closing);
        if (last) {
          closingBalance = toNumber(last[1]);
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
        let date = checkedDate(row[1] + " " + start.getFullYear());
        if (date < start) date = checkedDate(row[1] + " " + end.getFullYear());
        if (date < start || date > end) throw new Error("OCBC posting outside statement period.");
        const printedAmount = toNumber(row[3]), balance = toNumber(row[4]);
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
        statementPeriod: { start, end },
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
        const end = prefix.index + prefix[0].length;
        return line.slice(0, end) + maskParty(line.slice(end));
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
          var _a;
          return (_a = row[key]) != null ? _a : "";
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
  function uobTotal(parts, edges) {
    if (!edges || parts.length !== 3 || !/^Total$/i.test(parts[0].text)) return null;
    const [, movement, closing2] = parts;
    const aligned = (part, edge) => part.width > 0 && Math.abs(part.x + part.width - edge) <= part.height / 2;
    if (!aligned(closing2, edges[2])) return null;
    const debit = aligned(movement, edges[0]);
    const credit = aligned(movement, edges[1]);
    if (debit === credit) return null;
    return ["Total", debit ? movement.text : "0.00", credit ? movement.text : "0.00", closing2.text].join(" ");
  }
  function pageText(items) {
    var _a;
    const fragments = [];
    let separated = false;
    for (const item of items) {
      if (!((_a = item.str) == null ? void 0 : _a.trim())) {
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
    let uobHeading = false, edges = null;
    return rows.map((parts) => {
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
      const total = uobTotal(parts, edges);
      if (/^Total\b|End of Transaction/i.test(line)) edges = null;
      return total != null ? total : line;
    }).join("\n");
  }
  async function extractPdfText(bytes, pdfjs = globalThis.pdfjsLib) {
    if (!pdfjs) throw new Error("PDF reader unavailable. Check your connection and reload.");
    const task = pdfjs.getDocument({ data: new Uint8Array(bytes), isEvalSupported: false });
    try {
      const pdf = await task.promise;
      const pages = [];
      for (let i = 1; i <= pdf.numPages; i++) {
        const page = await pdf.getPage(i);
        pages.push(pageText((await page.getTextContent()).items));
        page.cleanup();
      }
      return pages.join("\n");
    } finally {
      await task.destroy();
    }
  }

  // src/exporters/download.js
  var columns = ["date", "description", "outgoing", "incoming", "balance", "currency", "bank", "accountNumber"];
  var headers = ["Date", "Description", "Withdrawal", "Deposit", "Balance", "Currency", "Bank", "Account Number"];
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
  function downloadName(statements) {
    var _a, _b, _c;
    const first = statements[0];
    const end = ((_a = first.statementPeriod) == null ? void 0 : _a.end) || ((_b = first.transactions.at(-1)) == null ? void 0 : _b.date) || ((_c = first.statementPeriod) == null ? void 0 : _c.start);
    const month = dayKey(end).slice(0, 7) || "UNDATED";
    const currency = statements.length > 1 ? "MULTI" : first.currency;
    return [month, first.bank, accountSuffix(first), currency].join("_");
  }
  function previewData(statements) {
    const rows = [];
    let count = 0;
    for (const statement of statements) {
      count += statement.transactions.length;
      if (rows.length >= 10) continue;
      const sample = { ...statement, transactions: statement.transactions.slice(0, 10 - rows.length) };
      rows.push(...toRows(sample, {
        includeHeaders: false,
        columns: ["date", "currency", "description", "outgoing", "incoming", "balance"]
      }));
    }
    return { rows, count };
  }
  function downloadCSV(statements) {
    return headers.join(",") + "\r\n" + toCSV(statements, { columns, includeHeaders: false, escapeFormulas: true });
  }
  function downloadWorkbook(statements, xlsx) {
    var _a;
    const book = xlsx.utils.book_new();
    for (const statement of statements) {
      const rows = toRows(statement, { columns, includeHeaders: false });
      for (const row of rows) {
        if (row[0]) row[0] = Date.parse(row[0] + "T00:00:00Z") / 864e5 + 25569;
        row[7] = String(row[7]);
      }
      const sheet = xlsx.utils.aoa_to_sheet([headers, ...rows]);
      sheet["!cols"] = [16, 55, 17, 17, 17, 12, 12, 22].map((wch) => ({ wch }));
      sheet["!autofilter"] = { ref: sheet["!ref"] };
      for (let i = 2; i <= rows.length + 1; i++) {
        if (((_a = sheet["A" + i]) == null ? void 0 : _a.t) === "n") sheet["A" + i].z = "dd mmm yyyy";
        for (const column of ["C", "D", "E"]) {
          const cell = sheet[column + i];
          if ((cell == null ? void 0 : cell.t) === "n") {
            cell.z = "#,##0.00";
            const width = sheet["!cols"][column.charCodeAt(0) - 65];
            width.wch = Math.max(width.wch, formatMoney(cell.v).length + 4);
          }
        }
      }
      xlsx.utils.book_append_sheet(book, sheet, statement.currency);
    }
    return book;
  }
  return __toCommonJS(stdin_exports);
})();

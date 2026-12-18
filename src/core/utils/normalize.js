const months = 'JAN FEB MAR APR MAY JUN JUL AUG SEP OCT NOV DEC'.split(' ');

export function parseDate(input) {
  let [day, month, year] = input.trim().split(/[-\s/]+/);
  if (day.length === 4) [day, year] = [year, day];
  const index = /^\d+$/.test(month) ? Number(month) - 1 : months.indexOf(month.slice(0, 3).toUpperCase());
  if (index < 0) return null;
  return new Date(Number(year) + (year.length === 2 ? 2000 : 0), index, Number(day));
}

export function toNumber(input) {
  const value = parseFloat(String(input).replace(/,/g, ''));
  return Number.isFinite(value) ? value : null;
}

// Bank dates are calendar days. Never shift them through UTC for exports or IDs.
export function dayKey(date) {
  if (!(date instanceof Date)) return date ?? '';
  const pad = n => String(n).padStart(2, '0');
  return [date.getFullYear(), pad(date.getMonth() + 1), pad(date.getDate())].join('-');
}

// Restrict bare lines to currency codes so a wrapped reference like "ABC"
// cannot silently start a new section. Labelled codes can be extended freely.
const codes = new Set(('AED AFN ALL AMD ANG AOA ARS AUD AWG AZN BAM BBD BDT BGN BHD BIF BMD BND BOB BRL BSD BTN BWP BYN BZD ' +
  'CAD CDF CHF CLP CNH CNY COP CRC CUP CVE CZK DJF DKK DOP DZD EGP ERN ETB EUR FJD FKP GBP GEL GHS GIP GMD GNF GTQ GYD ' +
  'HKD HNL HTG HUF IDR ILS INR IQD IRR ISK JMD JOD JPY KES KGS KHR KMF KPW KRW KWD KYD KZT LAK LBP LKR LRD LSL LYD ' +
  'MAD MDL MGA MKD MMK MNT MOP MRU MUR MVR MWK MXN MYR MZN NAD NGN NIO NOK NPR NZD OMR PAB PEN PGK PHP PKR PLN PYG ' +
  'QAR RMB RON RSD RUB RWF SAR SBD SCR SDG SEK SGD SHP SLE SOS SRD SSP STN SYP SZL THB TJS TMT TND TOP TRY TTD TWD TZS ' +
  'UAH UGX USD UYU UZS VES VND VUV WST XAF XCD XOF XPF YER ZAR ZMW ZWG').split(' '));

export function splitCurrencySections(text) {
  const sections = new Map();
  let lines;
  for (const line of text.split(/\r\n?|\n/)) {
    const header = line.trim().match(/^(?:(?:Account\s+)?(Currency)\s*[:=?]?\s*)?([a-z]{3})$/i);
    const currency = header?.[2].toUpperCase();
    if (header && (header[1] || codes.has(currency))) {
      lines = sections.get(currency) || [];
      sections.set(currency, lines);
    } else if (lines) lines.push(line);
  }
  if (!sections.size) return [{ currency: 'SGD', text: text.replace(/\r\n?/g, '\n') }];
  return Array.from(sections, ([currency, body]) => ({ currency, text: body.join('\n') }));
}

export function primarySection(text) {
  const sections = splitCurrencySections(text);
  return (sections.find(s => s.currency === 'SGD') || sections[0]).text;
}

// Two independent 32-bit accumulators for a portable, non-cryptographic row key.
export function transactionId(statement, row, index) {
  // Previously the ANEXT daily format always hashed null for the balance.
  // Keep those IDs stable when reimporting a statement parsed before this fix.
  const idBalance = statement.bank === 'ANEXT' && statement.statementTotals ? null : row.balance;
  const key = JSON.stringify([statement.bank, statement.accountNumber, statement.currency,
    dayKey(row.date), row.outgoing, row.incoming, idBalance, index]);
  let a = 2166136261, b = 5381;
  for (let i = 0; i < key.length; i++) {
    a = Math.imul(a ^ key.charCodeAt(i), 16777619);
    b = Math.imul(b, 33) ^ key.charCodeAt(i);
  }
  return [a, b].map(n => (n >>> 0).toString(16).padStart(8, '0')).join('');
}

// A PDF can store a heading as one glyph per item, with no word separators.
// Repair only the known table labels. Never compact amounts or descriptions.
export function headingNormalizer(labels) {
  const patterns = labels.map(label => {
    const letters = label.replace(/ /g, '').split('').join('[ \\t\\u00a0\\u200b]*');
    return [new RegExp('^[ \\t]*' + letters + '(?=\\s|\\d|[.:]|$)', 'gim'), label];
  });
  return text => {
    for (const [pattern, label] of patterns) text = text.replace(pattern, label);
    return text;
  };
}

export function compactHeading(text) {
  return text.replace(/[\s\u200b\u00ad\ufeff]+/g, '').toLowerCase();
}

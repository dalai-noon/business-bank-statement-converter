const mask = value => value.replace(/\S/g, 'X');
const digits = value => value.replace(/\d/g, '0');
const boundary = /^(?:Account\s+(?:No|Number|Statement|Summary)|(?:Statement )?Period|Currency|Date Description|Transaction Date|Balance (?:Brought|Carried)|Opening Balance|Closing Balance|Total\b|Issue Date|Page \d|[A-Z]{3}$|Withdrawal Deposit|Value Date|Continue on|Messages For You|\d{1,2}[- /][A-Za-z0-9]{2,9}[- /]\d{2,4}|\d{4}-\d\d-\d\d)/i;
const preserve = /\b\d{1,2}[- /](?:[a-z]{3,9}|\d\d)[- /]\d{2,4}\b|\b\d{4}-\d\d-\d\d\b|[\d,]+\.\d{2}\b|[^\s]+/gi;

function maskParty(text) {
  return text.replace(preserve, token =>
    /^(?:-|[\d,]+\.\d{2}|\d{1,2}[- /].+[- /]\d{2,4}|\d{4}-\d\d-\d\d)$/i.test(token) ? token : mask(token));
}

export function prepareFixtureText(rawText, { sanitize = true, extraRedactions = [], bankRules = [] } = {}) {
  if (!sanitize) return rawText;
  let holder = false, transfer = false;
  let text = rawText.split(/(\r\n?|\n)/).map(line => {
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
  }).join('');
  text = text
    .replace(/\b(?:19|20)\d{7}[A-Z]\b/gi, mask)
    .replace(/((?:Account|A\/C|Acct)\s*(?:No\.?|Number|Ending|#)?\s*[:\uFF1A]?\s*)(\d(?:[ -]?\d){3,})/gi,
      (_, label, number) => label + digits(number))
    .replace(/\b\d{3,}-\d{3,}-\d+\b/g, digits);
  // Match dates and amounts first so long numbers inside them are never IDs.
  text = text.replace(/\b(?:\d{4}-\d\d-\d\d|\d{1,2}[- /](?:[a-z]{3,9}|\d\d)[- /]\d{2,4}|[\d,]+\.\d{2})\b|\b[a-z0-9_-]{7,}\b/gi, token => {
    if (/^(?:\d{4}-\d\d-\d\d|\d{1,2}[- /](?:[a-z]{3,9}|\d\d)[- /]\d{2,4}|[\d,]+\.\d{2})$/i.test(token)) return token;
    if (/^\d+$/.test(token)) return digits(token);
    return /\d/.test(token) ? mask(token) : token;
  });
  text = text.replace(/(\b(?:ref(?:erence)?|txn|id)\b[ \t]*[:#-]?[ \t]*)([a-z]{6,})\b/gi,
    (_, label, id) => label + mask(id));
  for (const rule of [...bankRules, ...extraRedactions]) {
    if (typeof rule === 'string') {
      if (rule) text = text.split(rule).join(mask(rule));
    } else {
      text = text.replace(new RegExp(rule.source, rule.global ? rule.flags : rule.flags + 'g'), mask);
    }
  }
  return text;
}

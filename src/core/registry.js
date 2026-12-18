import anext from './parsers/anext.js';
import dbs from './parsers/dbs.js';
import uob from './parsers/uob.js';
import ocbc from './parsers/ocbc.js';

const parsers = [anext, dbs, ocbc, uob];

export function registerParser(parser) {
  if (typeof parser?.detect !== 'function' || typeof parser.parse !== 'function') {
    throw new TypeError('A parser needs detect(text) and parse(text).');
  }
  if (parsers.includes(parser)) throw new Error('Parser already registered');
  parsers.push(parser);
}

export function pickParser(text) {
  const matches = parsers.filter(parser => parser.detect(text));
  if (matches.length > 1) throw new Error('Multiple bank parsers match this statement.');
  if (!matches.length) throw new Error('Unsupported statement layout.');
  return matches[0];
}

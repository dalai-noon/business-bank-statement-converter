import { pickParser } from './registry.js';
import { parseOne, parseMany } from './parse.js';

export * from './registry.js';
export * from './balanceCheck.js';
export { splitCurrencySections } from './utils/normalize.js';
export { prepareFixtureText } from './utils/sanitizeFixture.js';
export { ParserOcbc } from './parsers/ocbc.js';
export { ParserAnext } from './parsers/anext.js';
export { ParserUob } from './parsers/uob.js';
export { ParserDbs } from './parsers/dbs.js';
export { toRows } from '../exporters/rows.js';
export { toCSV } from '../exporters/csv.js';

export function parseStatements(text, options) {
  return parseMany(pickParser(text), text, options);
}

export function parseStatement(text) {
  return parseOne(pickParser(text), text);
}

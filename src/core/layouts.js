// Bank detection runs first. Select once, before parsing or validation.
// A failed current parse must never become an opportunity to try weaker rules.
export function bankLayouts(current, ...alternatives) {
  const handlers = [current, ...alternatives];
  if (new Set(handlers.map(h => h.id)).size !== handlers.length) {
    throw new Error('Duplicate layout identifier.');
  }
  handlers.forEach(Object.freeze);
  function select(input) {
    if (!alternatives.length || current.matches(input)) return current;
    const matches = alternatives.filter(h => h.matches(input));
    if (matches.length > 1) throw new Error('Ambiguous bank statement layout.');
    return matches[0] || current;
  }
  return Object.freeze({
    current: current.id,
    ids: Object.freeze(handlers.map(h => h.id)),
    identify: input => select(input).id,
    parse(input, ...args) {
      return select(input).parse(input, ...args);
    }
  });
}

// Compact PDFs can lose spaces in heading labels. Repair only those labels,
// then use the same financial checks as the regular table.
export function tableLayouts(id, heading, normalize, ...legacy) {
  const router = bankLayouts({
    id,
    matches: input => input.standard && !input.changed,
    parse: (input, parser) => parser._parseTable(input.standard ? input.text : input.normalized)
  }, {
    id: id + '-compact',
    matches: input => input.standard && input.changed,
    parse: (input, parser) => parser._parseTable(input.normalized)
  }, ...legacy);
  function prepare(text) {
    const normalized = normalize(text);
    const standard = normalized.split(/\r?\n/).some(line => heading.test(line.trim().replace(/\s+/g, ' ')));
    return { text, normalized, standard, changed: normalized.toLowerCase() !== text.toLowerCase() };
  }
  return Object.freeze({
    ...router,
    identify: text => router.identify(prepare(text)),
    parse: (text, parser) => router.parse(prepare(text), parser)
  });
}

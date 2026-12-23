import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';

test('the browser gates both PDF entry points and consumes consent before starting a read', () => {
  const html = readFileSync(new URL('../docs/index.html', import.meta.url), 'utf8');
  const script = html.match(/<script>\s*(const api = BankStatementParser;[\s\S]*?)<\/script>/)[1];
  const elements = new Map();
  function element(id) {
    if (!elements.has(id)) elements.set(id, {
      checked: false, disabled: false, focus() {}, setAttribute() {}, replaceChildren() {},
      classList: { remove() {} }
    });
    return elements.get(id);
  }
  const document = { getElementById: element, querySelector: element };
  let loads = 0;
  // Stop at the PDF.js boundary. An unapproved file must never reach this point.
  const source = script.replace(/await import\('[^']+pdf\.min\.mjs'\)/, 'loadReader()');
  vm.runInNewContext(source, {
    document, BankStatementParser: {},
    loadReader() { loads++; throw new Error('test reader'); }
  });
  const consent = element('consent');
  const file = element('file');
  const choose = (files = [{size:1}]) => file.onchange({target:{files}});
  const drop = (files = [{size:1}]) => document.ondrop({preventDefault() {}, dataTransfer:{files}});
  assert.equal(file.disabled, true);
  for (const submit of [choose, drop]) {
    const prior = loads;
    submit();
    assert.equal(loads, prior);
    consent.checked = true;
    consent.onchange();
    assert.equal(file.disabled, false);
    submit(Array(13).fill({size:1}));
    assert.match(element('status').textContent, /Batch too large/);
    submit([{size:25_000_000},{size:25_000_001}]);
    assert.equal(loads, prior);
    assert.equal(consent.checked, true);
    submit([...Array(11).fill({size:4_000_000}), {size:6_000_000}]);
    assert.equal(loads, prior + 1);
    assert.equal(consent.checked, false);
    assert.equal(file.disabled, true);
  }
});

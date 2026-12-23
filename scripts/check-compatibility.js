import { run } from 'node:test';
import { readFileSync, readdirSync } from 'node:fs';
import { basename, join } from 'node:path';
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';

const path = 'tests/compatibility.json';
const required = JSON.parse(readFileSync(path, 'utf8'));
const key = (file, name) => file + ' / ' + name;
const pending = new Set(Object.entries(required).flatMap(([file, names]) => names.map(n => key(file,n))));
assert.ok(pending.size, 'Empty regression suite');
const base = process.env.COMPATIBILITY_BASE;
if (base && !/^0+$/.test(base)) {
  assert.match(base, /^[a-f0-9]{40}$/);
  const git = (...args) => execFileSync('git',args,{encoding:'utf8'});
  if (git('ls-tree','--name-only',base,'--',path).trim()) {
    const old = JSON.parse(git('show',base + ':' + path));
    for (const [file, names] of Object.entries(old)) {
      for (const name of names) assert.ok(pending.has(key(file,name)), 'Removed requirement: ' + name);
    }
  }
}
assert.deepEqual(readFileSync('dist/browser-bundle.js'),readFileSync('docs/browser-bundle.js'));
const files = readdirSync('tests').filter(f => f.endsWith('.test.js')).map(f => join('tests',f));
const count = pending.size;
for await (const {type, data} of run({files})) {
  if (type === 'test:fail' || data.skip || data.todo) {
    console.error(data.name, data.details?.error || 'Skipped or incomplete test');
    process.exitCode = 1;
  }
  if (type === 'test:pass' && data.file) pending.delete(key(basename(data.file),data.name));
}
assert.equal(pending.size, 0, 'Missing regression tests:\n' + [...pending].join('\n'));
if (!process.exitCode) console.log(count + ' required compatibility checks passed.');

import { run } from 'node:test';
import { readFileSync, readdirSync, mkdtempSync, writeFileSync, unlinkSync, rmdirSync } from 'node:fs';
import { basename, join } from 'node:path';
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';

const path = 'tests/compatibility.json';
const required = JSON.parse(readFileSync(path, 'utf8'));
const base = process.env.COMPATIBILITY_BASE || (process.env.GITHUB_EVENT_NAME === 'workflow_dispatch'
  ? execFileSync('git', ['rev-parse', 'HEAD^'], {encoding:'utf8'}).trim()
  : null);
const files = readdirSync('tests').filter(f => f.endsWith('.test.js')).map(f => join('tests',f));
assert.deepEqual(readFileSync('dist/browser-bundle.js'),readFileSync('docs/browser-bundle.js'));
await verify(files, required, 'Candidate');
if (base && !/^0+$/.test(base)) {
  assert.match(base, /^[a-f0-9]{40}$/);
  const git = (...args) => execFileSync('git',args,{encoding:'utf8'});
  if (git('ls-tree','--name-only',base,'--',path).trim()) {
    const old = JSON.parse(git('show',base + ':' + path));
    // Keep the same relative imports, but execute the base fixtures against
    // the candidate source and rebuilt bundles. Only tracked tests are copied.
    const dir = mkdtempSync('./.compatibility-');
    const prior = [];
    try {
      for (const [file, names] of Object.entries(old)) {
        assert.match(file, /^[a-z0-9_-]+\.test\.js$/i);
        for (const name of names) assert.ok(required[file]?.includes(name), 'Removed requirement: ' + name);
        const target = join(dir, file);
        writeFileSync(target, git('show', base + ':tests/' + file));
        prior.push(target);
      }
      await verify(prior, old, 'Previous revision');
    } finally {
      for (const file of prior) unlinkSync(file);
      rmdirSync(dir);
    }
  }
}

async function verify(files, inventory, label) {
  const key = (file, name) => file + ' / ' + name;
  const pending = new Set(Object.entries(inventory).flatMap(([file, names]) => names.map(n => key(file,n))));
  assert.ok(pending.size, 'Empty regression suite');
  const count = pending.size;
  for await (const {type, data} of run({files})) {
    if (type === 'test:fail' || data.skip || data.todo) {
      console.error(data.name, data.details?.error || 'Skipped or incomplete test');
      process.exitCode = 1;
    }
    if (type === 'test:pass' && data.file) pending.delete(key(basename(data.file),data.name));
  }
  assert.equal(pending.size, 0, 'Missing regression tests:\n' + [...pending].join('\n'));
  if (!process.exitCode) console.log(label, count, 'required compatibility checks passed.');
}

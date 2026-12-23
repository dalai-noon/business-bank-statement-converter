import { build } from 'esbuild';
import { createHash } from 'node:crypto';
import { copyFile, readFile, writeFile } from 'node:fs/promises';

for (const [extractor, outfile] of [['apps-script', 'dist/BankStatementParser.gs'],
                                    ['pdfjs', 'dist/browser-bundle.js']]) {
  const banner = extractor === 'pdfjs'
    ? { js: '/*! fflate\n' + (await readFile('node_modules/fflate/LICENSE', 'utf8')).replaceAll('\r', '') + '*/' }
    : {};
  await build({
    banner, conditions: ['browser'],
    stdin: {
      contents: "export * from './src/core/index.js'; export * from './src/extractors/" + extractor + ".js';" +
        (extractor === 'pdfjs' ? "export * from './src/exporters/download.js';" : ""),
      resolveDir: process.cwd()
    },
    bundle: true, format: 'iife', globalName: 'BankStatementParser',
    platform: 'neutral', target: 'es2019', outfile
  });
}
// Pages can publish only docs/. Keep a matching classic script for file:// too.
await copyFile('dist/browser-bundle.js', 'docs/browser-bundle.js');

// Keep Pages HTML and the matching parser together across browser caches.
const bundle = await readFile('docs/browser-bundle.js');
const version = createHash('sha256').update(bundle).digest('hex').slice(0, 16);
const html = await readFile('docs/index.html', 'utf8');
await writeFile('docs/index.html', html.replace(/src="browser-bundle\.js(?:\?v=[a-f0-9]+)?"/,
  'src="browser-bundle.js?v=' + version + '"'));

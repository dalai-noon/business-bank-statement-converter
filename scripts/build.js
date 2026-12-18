import { build } from 'esbuild';
import { copyFile } from 'node:fs/promises';

for (const [extractor, outfile] of [['apps-script', 'dist/BankStatementParser.gs'],
                                    ['pdfjs', 'dist/browser-bundle.js']]) {
  await build({
    stdin: {
      contents: "export * from './src/core/index.js'; export * from './src/extractors/" + extractor + ".js';",
      resolveDir: process.cwd()
    },
    bundle: true, format: 'iife', globalName: 'BankStatementParser',
    platform: 'neutral', target: 'es2019', outfile
  });
}
// Pages can publish only docs/. Keep a matching classic script for file:// too.
await copyFile('dist/browser-bundle.js', 'docs/browser-bundle.js');

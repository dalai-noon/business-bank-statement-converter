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
        (extractor === 'pdfjs' ? "export * from './src/exporters/download.js'; export { createScanReader } from './src/extractors/browser-ocr.js';" : ""),
      resolveDir: process.cwd()
    },
    bundle: true, format: 'iife', globalName: 'BankStatementParser',
    platform: 'neutral', target: 'es2019', outfile
  });
}
// Pages can publish only docs/. Keep a matching classic script for file:// too.
await copyFile('dist/browser-bundle.js', 'docs/browser-bundle.js');

// Load OCR separately. The core embeds its Wasm, and the worker gets the
// English model as bytes, so both run with connect-src 'none'.
const tesseract = 'node_modules/tesseract.js';
const core = 'node_modules/tesseract.js-core';
const [client, worker, wasm, model, license, coreLicense, clientNotices, workerNotices] = await Promise.all([
  readFile(tesseract + '/dist/tesseract.min.js', 'utf8'),
  readFile(tesseract + '/dist/worker.min.js', 'utf8'),
  readFile(core + '/tesseract-core-lstm.wasm.js', 'utf8'),
  readFile('node_modules/@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz'),
  readFile(tesseract + '/LICENSE.md', 'utf8'),
  readFile(core + '/LICENSE', 'utf8'),
  readFile(tesseract + '/dist/tesseract.min.js.LICENSE.txt', 'utf8'),
  readFile(tesseract + '/dist/worker.min.js.LICENSE.txt', 'utf8')
]);
const notices = [
  'Tesseract.js, Tesseract.js core and English trained data',
  license, coreLicense, clientNotices, workerNotices
].join('\n').replaceAll('*/', '* /');
const stripSourceMap = source => source.replace(/^\/\/# sourceMappingURL=.*$/gm, '');
// Serve the model lookup from memory inside the worker. Tesseract's normal
// language initialization uses its language code and looks up this fixed path.
const workerSource = wasm + '\n;(function(fetch) {\n' + stripSourceMap(worker) +
  '\n})(async url => {\n' +
  '  if (url !== "statement-model:/eng.traineddata.gz") throw new Error("Unknown OCR asset.");\n' +
  '  const bytes = Uint8Array.from(atob("' + model.toString('base64') + '"), char => char.charCodeAt(0));\n' +
  '  return new Response(bytes);\n' +
  '});\n';
await writeFile('docs/statement-ocr.js', '/*!\n' + notices + '\n*/\n' +
  stripSourceMap(client) + '\n;globalThis.StatementOcrWorker = ' + JSON.stringify(workerSource) + ';\n');

// Keep Pages HTML and the matching parser together across browser caches.
const bundle = await readFile('docs/browser-bundle.js');
const version = createHash('sha256').update(bundle).digest('hex').slice(0, 16);
const html = await readFile('docs/index.html', 'utf8');
await writeFile('docs/index.html', html.replace(/src="browser-bundle\.js(?:\?v=[a-f0-9]+)?"/,
  'src="browser-bundle.js?v=' + version + '"'));

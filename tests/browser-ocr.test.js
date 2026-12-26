import assert from 'node:assert/strict';
import test from 'node:test';
import { extractPdfText } from '../src/extractors/pdfjs.js';
import { scanPageText } from '../src/extractors/browser-ocr.js';

test('PDF extraction recognizes only scanned pages and preserves mixed page order', async () => {
  const cleaned = [];
  let destroyed = 0;
  const content = [
    [{ str: 'Selectable heading', transform: [1, 0, 0, 1, 0, 10] }],
    [],
    [],
    [{ str: 'Selectable footer', transform: [1, 0, 0, 1, 0, 10] }]
  ];
  const pdfjs = {
    getDocument: () => ({
      promise: Promise.resolve({
        numPages: content.length,
        async getPage(number) {
          return {
            async getTextContent() { return { items: content[number - 1] }; },
            async getOperatorList() { return { fnArray: number === 2 ? [1] : [] }; },
            cleanup() { cleaned.push(number); }
          };
        }
      }),
      async destroy() { destroyed++; }
    })
  };
  const bytes = new Uint8Array();
  const options = {
    async recognizePage(_page, number, count) {
      assert.equal(number, 2);
      assert.equal(count, 4);
      return 'Recognized scan';
    }
  };
  assert.equal(await extractPdfText(bytes, pdfjs, options),
    'Selectable heading\nRecognized scan\nSelectable footer');
  assert.deepEqual(cleaned, [1, 2, 3, 4]);
  await assert.rejects(extractPdfText(bytes, pdfjs, {
    async recognizePage() { throw new Error('unreadable scan'); }
  }), /unreadable scan/);
  assert.deepEqual(cleaned.slice(4), [1, 2]);
  assert.equal(destroyed, 2);
  assert.equal(await extractPdfText(bytes, pdfjs), 'Selectable heading\n\n\nSelectable footer');
});

test('OCR rejoins printed columns and preserves evidence for an empty gross total', () => {
  const line = (y, ...cells) => ({
    baseline: { y0: y },
    bbox: { y0: y - 10, y1: y },
    words: cells.map(([text, x1]) => ({ text, bbox: { x0: x1 - 20, x1 } }))
  });
  const blocks = [
    { paragraphs: [{ lines: [
      line(10, ['Date', 20], ['Description', 55], ['Withdrawals', 100], ['Deposits', 200], ['Balance', 300]),
      line(30, ['SGD', 100], ['SGD', 200]),
      line(40, ['01Jan', 20], ['DEMO 02Jan', 90], ['2.00', 200], ['7.00', 300]),
      line(50, ['Total', 20], ['2.00', 200])
    ] }] },
    { paragraphs: [{ lines: [line(30, ['SGD', 300]), line(50, ['7.00', 300])] }] }
  ];
  assert.equal(scanPageText(blocks),
    'Date Description Withdrawals Deposits Balance\nSGD SGD SGD\n01 Jan DEMO 02Jan 2.00 7.00\nTotal 0.00 2.00 7.00');
  assert.equal(scanPageText(null), '');
});

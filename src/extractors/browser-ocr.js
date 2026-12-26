import { pageText } from './pdfjs.js';

let assetsPromise;

function loadAssets() {
  assetsPromise ??= new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = new URL('statement-ocr.js', document.baseURI).href;
    script.onload = () => {
      script.remove();
      const { Tesseract, StatementOcrWorker } = globalThis;
      if (Tesseract?.createWorker && StatementOcrWorker) resolve({ Tesseract, workerSource: StatementOcrWorker });
      else reject(new Error('OCR assets were incomplete.'));
    };
    script.onerror = () => {
      script.remove();
      reject(new Error('OCR assets could not load.'));
    };
    document.head.append(script);
  }).catch(error => {
    assetsPromise = undefined;
    throw error;
  });
  return assetsPromise;
}

async function startWorker() {
  const { Tesseract, workerSource } = await loadAssets();
  const url = URL.createObjectURL(new Blob([workerSource], { type: 'application/javascript' }));
  try {
    let timeout;
    let expired = false;
    const failure = new Promise((_, reject) => {
      timeout = setTimeout(() => {
        expired = true;
        reject(new Error('OCR startup timed out.'));
      }, 60_000);
    });
    try {
      const starting = Tesseract.createWorker('eng', Tesseract.OEM.LSTM_ONLY, {
        workerPath: url,
        workerBlobURL: false,
        langPath: 'statement-model:',
        cacheMethod: 'none',
        errorHandler() {}
      });
      starting.then(created => {
        if (expired) return created.terminate();
      }, () => {});
      return await Promise.race([starting, failure]);
    } finally {
      clearTimeout(timeout);
    }
  } finally {
    URL.revokeObjectURL(url);
  }
}

// Rejoin separated OCR columns using their line baselines, then use the same
// row and printed-total reconstruction as the selectable-text extractor.
export function scanPageText(blocks) {
  const items = [];
  for (const block of blocks ?? []) {
    for (const paragraph of block.paragraphs) {
      for (const line of paragraph.lines) {
        const y = -(line.baseline?.y0 ?? line.bbox.y1);
        const height = line.bbox.y1 - line.bbox.y0;
        for (const { text, bbox } of line.words) {
          items.push({
            str: text + ' ', transform: [1, 0, 0, 1, bbox.x0, y],
            width: bbox.x1 - bbox.x0, height
          });
        }
      }
    }
  }
  // OCR can combine a printed day and month into one word. Restore only
  // the separator in a leading date, leaving the recognized characters intact.
  return pageText(items).replace(/^(\d{1,2})(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)(?=\s)/gim, '$1 $2');
}

export function createScanReader() {
  let worker;
  return {
    async recognize(page) {
      try {
        worker ??= await startWorker();
      } catch {
        throw new ScanReadError('Could not load local OCR. Reconnect and try again, or use a PDF with selectable text.');
      }
      const canvas = document.createElement('canvas');
      try {
        const size = page.getViewport({ scale: 1 });
        // Aim for about 220 dpi without exceeding common mobile canvas limits.
        const scale = Math.min(3, 4096 / Math.max(size.width, size.height),
          Math.sqrt(8_000_000 / (size.width * size.height)));
        const viewport = page.getViewport({ scale });
        canvas.width = Math.ceil(viewport.width);
        canvas.height = Math.ceil(viewport.height);
        await page.render({ canvasContext: canvas.getContext('2d'), viewport, annotationMode: 0 }).promise;
        const image = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
        if (!image) throw new Error('Could not rasterize the PDF page.');
        const { data } = await worker.recognize(image, { rotateAuto: true }, { blocks: true });
        const text = scanPageText(data.blocks);
        if (text.trim()) return text;
        throw new Error('No text recognized.');
      } catch {
        throw new ScanReadError('Could not read a scanned page. Try a clearer scan or a PDF with selectable text.');
      } finally {
        canvas.width = canvas.height = 0;
      }
    },
    async close() {
      await worker?.terminate();
    }
  };
}

class ScanReadError extends Error {
  name = 'ScanReadError';
}

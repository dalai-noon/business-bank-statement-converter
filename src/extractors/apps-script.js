/**
 * Extracts text from a PDF using Drive's OCR-on-copy conversion. Works well
 * for statements with a real text layer; degrades badly on scanned/
 * image-only PDFs -- that's a known limitation of this approach, not
 * something this function tries to work around.
 *
 * Requires the "Drive API" advanced service to be enabled in the Apps
 * Script project (Editor -> Services -> Drive API), since DriveApp alone
 * has no OCR-conversion path.
 */
export function extractPdfText(file) {
  const blob = file.getBlob();
  const resource = {
    title: file.getName() + ' (OCR temp)',
    // Drive v2 expects the source MIME type. The v3 branch specifies the target.
    mimeType: blob.getContentType()
  };
  const options = { ocr: true, ocrLanguage: 'en' };

  const tempFile = insertWithOcrRetry(resource, blob, options);
  try {
    return DocumentApp.openById(tempFile.id).getBody().getText();
  } finally {
    DriveApp.getFileById(tempFile.id).setTrashed(true);
  }
}

/**
 * Drive.Files.insert with OCR, retrying on Drive's per-user OCR rate limit
 * using exponential backoff (2s, 4s, 8s, 16s, 32s). Non-rate-limit errors
 * are rethrown immediately.
 */
function insertWithOcrRetry(resource, blob, options) {
  const maxAttempts = 6;
  let delayMs = 2000;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      if (Drive.Files.create) {
        return Drive.Files.create({
          name: resource.title, mimeType: 'application/vnd.google-apps.document'
        }, blob, { ocrLanguage: options.ocrLanguage });
      }
      return Drive.Files.insert(resource, blob, options);
    } catch (err) {
      const msg = String((err && err.message) || err).toLowerCase();
      const isRateLimit = msg.indexOf('rate limit') !== -1 ||
                          msg.indexOf('ratelimitexceeded') !== -1 ||
                          msg.indexOf('userratelimitexceeded') !== -1;
      if (!isRateLimit || attempt === maxAttempts) throw err;
      Utilities.sleep(delayMs);
      delayMs = Math.min(delayMs * 2, 32000);
    }
  }
}

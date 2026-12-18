// PDF.js emits positioned fragments, sometimes in column order.
export function pageText(items) {
  const fragments = [];
  let separated = false;
  for (const item of items) {
    if (!item.str?.trim()) {
      if (item.str) separated = true;
      continue;
    }
    fragments.push({
      x: item.transform[4], y: item.transform[5], width: item.width || 0,
      height: item.height || 10, text: item.str.trim(), space: /\s$/.test(item.str),
      leadingSpace: separated || /^\s/.test(item.str)
    });
    separated = false;
  }
  fragments.sort((a, b) => b.y - a.y);
  const rows = [];
  let row;
  for (const part of fragments) {
    if (!row || row[0].y - part.y > Math.min(row[0].height, part.height) * 0.35) {
      row = [];
      rows.push(row);
    }
    row.push(part);
  }
  return rows.map(parts => {
    parts.sort((a, b) => a.x - b.x);
    let line = '', previous;
    for (const part of parts) {
      if (previous && (previous.space || part.leadingSpace || !previous.width ||
          part.x - previous.x - previous.width > part.height * 0.12)) line += ' ';
      line += part.text;
      previous = part;
    }
    return line;
  }).join('\n');
}

export async function extractPdfText(bytes, pdfjs = globalThis.pdfjsLib) {
  if (!pdfjs) throw new Error('PDF reader unavailable. Check your connection and reload.');
  const task = pdfjs.getDocument({ data: new Uint8Array(bytes), isEvalSupported: false });
  try {
    const pdf = await task.promise;
    const pages = [];
    for (let i = 1; i <= pdf.numPages; i++) {
      const page = await pdf.getPage(i);
      pages.push(pageText((await page.getTextContent()).items));
      page.cleanup();
    }
    return pages.join('\n');
  } finally {
    await task.destroy();
  }
}

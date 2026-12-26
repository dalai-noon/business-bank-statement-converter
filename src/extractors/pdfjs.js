// Restore blank gross totals only when the printed column edges prove alignment.
function aligned(part, edge) {
  return part.width > 0 && Math.abs(part.x + part.width - edge) <= part.height / 2;
}

function dbsTotal(parts, edges) {
  if (!edges || parts.length !== 2 || !/^Total$/i.test(parts[0].text)) return null;
  const movement = parts[1];
  const debit = aligned(movement, edges[0]), credit = aligned(movement, edges[1]);
  if (debit === credit || !/^[\d,]+\.\d{2}$/.test(movement.text)) return null;
  return debit ? 'Total ' + movement.text + ' 0.00' : 'Total 0.00 ' + movement.text;
}

function uobTotal(parts, edges) {
  // Some PDFs draw DR separately to the right of an aligned balance.
  if (edges && parts.length >= 3 && /^DR$/i.test(parts[parts.length - 1].text)) {
    const closing = parts[parts.length - 2];
    if (aligned(closing, edges[2])) {
      parts = [...parts.slice(0, -2), { ...closing, text: closing.text + ' DR' }];
    }
  }
  if (edges && parts.length === 2 && /^Total$/i.test(parts[0].text) &&
      aligned(parts[1], edges[2]) && !aligned(parts[1], edges[0]) && !aligned(parts[1], edges[1])) {
    return 'Total 0.00 0.00 ' + parts[1].text;
  }
  if (!edges || parts.length !== 3 || !/^Total$/i.test(parts[0].text)) return null;
  const [, movement, closing] = parts;
  if (!aligned(closing, edges[2])) return null;
  const debit = aligned(movement, edges[0]);
  const credit = aligned(movement, edges[1]);
  if (debit === credit) return null;
  return ['Total', debit ? movement.text : '0.00', credit ? movement.text : '0.00', closing.text].join(' ');
}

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
  let uobHeading = false, edges = null, dbsEdges = null;
  return rows.map(parts => {
    parts.sort((a, b) => a.x - b.x);
    let line = '', previous;
    for (const part of parts) {
      if (previous && (previous.space || part.leadingSpace || !previous.width ||
          part.x - previous.x - previous.width > part.height * 0.12)) line += ' ';
      line += part.text;
      previous = part;
    }
    if (uobHeading && parts.length === 3 && parts.every(p => /^SGD$/i.test(p.text))) {
      edges = parts.map(p => p.x + p.width);
    }
    uobHeading = /^Date Description Withdrawals Deposits Balance$/i.test(line);
    if (/Withdrawal Deposit Balance$/i.test(line) &&
        /^Withdrawal$/i.test(parts[parts.length - 3]?.text) && /^Deposit$/i.test(parts[parts.length - 2]?.text)) {
      dbsEdges = parts.slice(-3, -1).map(p => p.x + p.width);
    }
    const total = uobTotal(parts, edges) ?? dbsTotal(parts, dbsEdges);
    if (/^Total\b|End of Transaction/i.test(line)) edges = dbsEdges = null;
    return total ?? line;
  }).join('\n');
}

export async function extractPdfText(bytes, pdfjs = globalThis.pdfjsLib, { recognizePage } = {}) {
  if (!pdfjs) throw new Error('PDF reader unavailable. Check your connection and reload.');
  const task = pdfjs.getDocument({ data: new Uint8Array(bytes), isEvalSupported: false });
  try {
    const pdf = await task.promise;
    const pages = [];
    for (let i = 1; i <= pdf.numPages; i++) {
      const page = await pdf.getPage(i);
      try {
        const text = pageText((await page.getTextContent()).items);
        if (text.trim() || !recognizePage) {
          pages.push(text);
        } else if ((await page.getOperatorList()).fnArray.length) {
          pages.push(await recognizePage(page, i, pdf.numPages));
        }
      } finally {
        page.cleanup();
      }
    }
    return pages.join('\n');
  } finally {
    await task.destroy();
  }
}

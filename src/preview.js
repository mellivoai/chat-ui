import { escapeHtml as e } from './safe.js';

async function readZipEntries(buffer, filterFn) {
  const view = new DataView(buffer);
  const bytes = new Uint8Array(buffer);
  let eocd = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65557); i--) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd === -1) throw Error('Invalid ZIP');
  const count = view.getUint16(eocd + 10, true);
  let ptr = view.getUint32(eocd + 16, true);
  const decoder = new TextDecoder();
  const out = new Map();

  for (let i = 0; i < count && ptr + 46 <= bytes.length; i++) {
    if (view.getUint32(ptr, true) !== 0x02014b50) break;
    const method = view.getUint16(ptr + 10, true);
    const compSize = view.getUint32(ptr + 20, true);
    const nameLen = view.getUint16(ptr + 28, true);
    const extraLen = view.getUint16(ptr + 30, true);
    const commentLen = view.getUint16(ptr + 32, true);
    const localOffset = view.getUint32(ptr + 42, true);
    const name = decoder.decode(bytes.subarray(ptr + 46, ptr + 46 + nameLen));
    ptr += 46 + nameLen + extraLen + commentLen;

    if (!filterFn(name)) continue;
    const lfhNameLen = view.getUint16(localOffset + 26, true);
    const lfhExtraLen = view.getUint16(localOffset + 28, true);
    const dataStart = localOffset + 30 + lfhNameLen + lfhExtraLen;
    const slice = bytes.subarray(dataStart, dataStart + compSize);
    if (method === 0) {
      out.set(name, decoder.decode(slice));
    } else if (method === 8 && typeof DecompressionStream !== 'undefined') {
      const text = await new Response(
        new Blob([slice]).stream().pipeThrough(new DecompressionStream('deflate-raw')),
      ).text();
      out.set(name, text);
    }
  }
  return out;
}

function parseXml(xml) {
  return new DOMParser().parseFromString(xml, 'application/xml');
}

function tags(node, localName) {
  const byNs = node.getElementsByTagNameNS?.('*', localName);
  return byNs && byNs.length ? [...byNs] : [...node.getElementsByTagName(localName)];
}

function colIndex(ref, fallback) {
  const letters = (ref || '').replace(/[0-9]/g, '');
  if (!letters) return fallback;
  let idx = 0;
  for (let i = 0; i < letters.length; i++)
    idx = idx * 26 + (letters.charCodeAt(i) - 64);
  return Math.max(0, idx - 1);
}

export async function previewOfficeFile(file, ext) {
  const buf = await file.arrayBuffer();
  if (ext === 'DOCX') {
    const entries = await readZipEntries(buf, (n) => n === 'word/document.xml');
    const xml = entries.get('word/document.xml');
    if (!xml) return null;
    const doc = parseXml(xml);
    const paras = tags(doc, 'p')
      .map((p) => tags(p, 't').map((t) => t.textContent).join(''))
      .filter((t) => t.trim());
    return paras.length
      ? '<div class="preview-doc">' +
          paras.map((p) => '<p>' + e(p) + '</p>').join('') +
          '</div>'
      : '<div class="preview-empty"><p>This Word document has no text content.</p></div>';
  }

  if (ext === 'XLSX') {
    const entries = await readZipEntries(
      buf,
      (n) =>
        /^xl\/sharedStrings\.xml$/i.test(n) ||
        /^xl\/worksheets\/[^/]+\.xml$/i.test(n),
    );
    const ssKey = [...entries.keys()].find((k) =>
      /^xl\/sharedStrings\.xml$/i.test(k),
    );
    const ssXml = ssKey ? entries.get(ssKey) : null;
    const shared = ssXml
      ? tags(parseXml(ssXml), 'si').map((si) =>
          tags(si, 't').map((t) => t.textContent).join(''),
        )
      : [];
    const sheetNames = [...entries.keys()]
      .filter((k) => k !== ssKey)
      .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
    if (!sheetNames.length) return null;
    const doc = parseXml(entries.get(sheetNames[0]));
    const rows = tags(doc, 'row').slice(0, 200);
    if (!rows.length)
      return '<div class="preview-empty"><p>This Excel worksheet is empty (no rows).</p></div>';
    const htmlRows = rows.map((row) => {
      const cells = [];
      for (const c of tags(row, 'c')) {
        const idx = colIndex(c.getAttribute('r'), cells.length);
        const type = c.getAttribute('t');
        let val = '';
        if (type === 's') {
          const v = tags(c, 'v')[0]?.textContent;
          val = shared[Number(v)] ?? '';
        } else if (type === 'inlineStr') {
          val = tags(c, 't').map((t) => t.textContent).join('');
        } else {
          val = tags(c, 'v')[0]?.textContent ?? '';
        }
        cells[idx] = val;
      }
      return (
        '<tr>' +
        Array.from({ length: cells.length }, (_, i) =>
          '<td>' + e(cells[i] ?? '') + '</td>',
        ).join('') +
        '</tr>'
      );
    });
    return (
      '<div class="preview-sheet"><table><tbody>' +
      htmlRows.join('') +
      '</tbody></table></div>'
    );
  }

  if (ext === 'PPTX') {
    const entries = await readZipEntries(buf, (n) =>
      /^ppt\/slides\/slide\d+\.xml$/i.test(n),
    );
    const slides = [...entries.keys()].sort((a, b) =>
      a.localeCompare(b, undefined, { numeric: true }),
    );
    if (!slides.length) return null;
    return (
      '<div class="preview-slides">' +
      slides
        .map((name, i) => {
          const doc = parseXml(entries.get(name));
          const lines = tags(doc, 'p')
            .map((p) => tags(p, 't').map((t) => t.textContent).join(''))
            .filter((t) => t.trim());
          return (
            '<div class="preview-slide"><strong>Slide ' +
            (i + 1) +
            '</strong>' +
            (lines.length
              ? lines.map((l) => '<p>' + e(l) + '</p>').join('')
              : '<p><em>No text on this slide</em></p>') +
            '</div>'
          );
        })
        .join('') +
      '</div>'
    );
  }
  return null;
}

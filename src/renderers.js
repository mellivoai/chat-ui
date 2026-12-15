import { escapeHtml, safeUrl } from './safe.js';
import { renderMarkdown } from './markdown.js';

export { escapeHtml, safeUrl };
const e = escapeHtml;

export class RendererRegistry {
  constructor() {
    this._renderers = new Map();
    this._registerDefaults();
  }

  has(type) {
    return this._renderers.has(type);
  }

  register(type, rendererFn) {
    if (!type || typeof rendererFn !== 'function')
      throw TypeError('Expected renderer function');
    this._renderers.set(type, rendererFn);
    return this;
  }

  render(block, context) {
    const fn =
      this._renderers.get(block.type) ||
      (block.category === 'programming_language' && this._renderers.get('code')) ||
      (block.metadata?.filename && this._renderers.get('file')) ||
      this._renderers.get('fallback');
    return fn(block, context);
  }

  _registerDefaults() {
    this.register('form', (block, ctx) =>
      ctx?.form ? ctx.form() : this._renderers.get('fallback')(block),
    );
    this.register('text', (b) => `<div class="uc-text">${e(b.payload?.data ?? '')}</div>`);
    this.register(
      'markdown',
      (b) => `<div class="uc-text uc-md">${renderMarkdown(b.payload?.data ?? '')}</div>`,
    );
    this.register('table', (b, ctx) => renderTable(b, ctx));
    this.register('sources', (b, ctx) => renderSources(b, ctx));
    this.register('notice', (b) => {
      const d = b.payload?.data ?? {};
      const tone = ['info', 'warning', 'error', 'success'].includes(d.tone) ? d.tone : 'info';
      const body = `<div>${renderMarkdown(typeof d === 'string' ? d : d.text ?? '')}</div>`;
      // collapsed: only the title shows until the person opens it
      return d.collapsed && d.title
        ? `<details class="uc-notice uc-notice-${tone}"><summary>${e(d.title)}</summary>${body}</details>`
        : `<div class="uc-notice uc-notice-${tone}">` + (d.title ? `<strong>${e(d.title)}</strong>` : '') + body + '</div>';
    });
    this.register(
      'sql',
      (b) => `<pre class="uc-code" data-lang="sql"><code>${e(b.payload?.data ?? '')}</code></pre>`,
    );
    this.register(
      'code',
      (b) =>
        `<pre class="uc-code" data-lang="${e(b.format || 'code')}"><code>${e(
          typeof b.payload?.data === 'string' ? b.payload.data : b.payload?.data?.code ?? '',
        )}</code></pre>`,
    );
    this.register('json', (b) => {
      const text =
        typeof b.payload?.data === 'string'
          ? b.payload.data
          : JSON.stringify(b.payload?.data, null, 2);
      return `<pre class="uc-code" data-lang="json"><code>${e(text)}</code></pre>`;
    });
    // Raw HTML is never trusted: it is shown as text.
    this.register('html', (b) => `<div class="uc-text">${e(b.payload?.data ?? '')}</div>`);
    this.register('image', (b) => {
      const src = safeUrl(b.payload?.uri || b.payload?.data, { allowData: true });
      return src
        ? `<img class="uc-image" src="${e(src)}" alt="${e(b.metadata?.alt || b.metadata?.filename || 'image')}" />`
        : this._renderers.get('fallback')(b);
    });
    this.register('audio', (b) => {
      const src = safeUrl(b.payload?.uri || b.payload?.data, { allowData: true });
      return src ? `<audio class="uc-audio" controls src="${e(src)}"></audio>` : '';
    });
    this.register('video', (b) => {
      const src = safeUrl(b.payload?.uri || b.payload?.data, { allowData: true });
      return src ? `<video class="uc-video" controls src="${e(src)}"></video>` : '';
    });
    this.register(
      'pdf',
      (b) => `<div class="uc-doc">📄 ${e(b.metadata?.filename || 'Document.pdf')}</div>`,
    );
    this.register('file', (b) => {
      const name = b.metadata?.filename || b.payload?.data || 'File';
      const ext = (name.includes('.') ? name.split('.').pop() : 'FILE').slice(0, 6).toUpperCase();
      const size = formatSize(b.metadata?.sizeBytes);
      return (
        `<div class="uc-file">` +
        `<span class="uc-file-badge">${e(ext)}</span>` +
        `<div class="uc-file-info"><strong>${e(name)}</strong>` +
        (size ? `<small>${e(size)}</small>` : '') +
        `</div></div>`
      );
    });
    this.register(
      'fallback',
      (b) =>
        `<div class="uc-fallback">[${e(b.type)}] ${e(
          JSON.stringify(b.payload?.data ?? b.payload?.uri ?? ''),
        )}</div>`,
    );
  }
}

export function formatSize(bytes) {
  return typeof bytes !== 'number'
    ? ''
    : bytes < 1024
      ? bytes + ' B'
      : bytes < 1048576
        ? Math.round(bytes / 1024) + ' KB'
        : (bytes / 1048576).toFixed(1) + ' MB';
}

const cellText = (v) =>
  v == null ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v);

// The table as HTML. Kept separate from the DOM so it can be tested in Node.
export function tableHtml(data, { sortBy = null, dir = 1, limit = 200 } = {}) {
  const d = data ?? {};
  const columns = Array.isArray(d.columns)
    ? d.columns.map((c) => (typeof c === 'string' ? { field: c, title: c } : c))
    : Object.keys(d.rows?.[0] ?? {}).map((k) => ({ field: k, title: k }));
  const rows = Array.isArray(d.rows) ? d.rows : [];
  const col = columns.find((c) => c.field === sortBy);
  const sorted = col
    ? [...rows].sort((a, z) => {
        const x = a?.[sortBy];
        const y = z?.[sortBy];
        if (col.type === 'number') return (Number(x) - Number(y)) * dir;
        return cellText(x).localeCompare(cellText(y), undefined, { numeric: true }) * dir;
      })
    : rows;
  const shown = sorted.slice(0, limit);
  const num = (c) => (c.type === 'number' ? ' class="num"' : '');
  return (
    (d.title ? `<h4>${e(d.title)}</h4>` : '') +
    '<div class="uc-table-wrap"><table class="uc-table"><thead><tr>' +
    columns
      .map(
        (c) =>
          `<th${num(c)}><button type="button" data-sort="${e(c.field)}">${e(c.title ?? c.field)}${
            sortBy === c.field ? (dir > 0 ? ' ▲' : ' ▼') : ''
          }</button></th>`,
      )
      .join('') +
    '</tr></thead><tbody>' +
    shown
      .map((r) => '<tr>' + columns.map((c) => `<td${num(c)}>${e(cellText(r?.[c.field]))}</td>`).join('') + '</tr>')
      .join('') +
    '</tbody></table></div>' +
    (rows.length > shown.length
      ? `<small class="uc-muted">Showing ${shown.length} of ${rows.length} rows</small>`
      : '')
  );
}

// Table block: { title?, columns: [{ field, title?, type?: 'number' }], rows: [{...}] }
// Click a header to sort.
export function renderTable(b) {
  const wrap = document.createElement('div');
  wrap.className = 'uc-table-card';
  let sortBy = null;
  let dir = 1;
  const draw = () => (wrap.innerHTML = tableHtml(b.payload?.data, { sortBy, dir }));
  wrap.addEventListener('click', (ev) => {
    const btn = ev.target.closest?.('[data-sort]');
    if (!btn) return;
    if (sortBy === btn.dataset.sort) dir = -dir;
    else {
      sortBy = btn.dataset.sort;
      dir = 1;
    }
    draw();
  });
  draw();
  return wrap;
}

export function sourcesHtml(d, canPreview = false) {
  const items = Array.isArray(d) ? d : Array.isArray(d?.items) ? d.items : [];
  if (!items.length) return '';
  return (
    `<details class="uc-sources"><summary>${e(d.title || `Sources (${items.length})`)}</summary><ol>` +
    items
      .map((s, i) => {
        const url = safeUrl(s.url);
        const title = e(s.title ?? s.label ?? s.id ?? 'Source');
        return (
          '<li>' +
          (url
            ? `<a href="${e(url)}" target="_blank" rel="noopener noreferrer">${title}</a>`
            : `<strong>${title}</strong>`) +
          (s.detail ? ` <span class="uc-muted">${e(s.detail)}</span>` : '') +
          (s.quote ? `<blockquote>${e(s.quote)}</blockquote>` : '') +
          (canPreview && s.preview ? `<button type="button" class="uc-source-open" data-source="${i}">Show in document</button>` : '') +
          '</li>'
        );
      })
      .join('') +
    '</ol></details>'
  );
}

// Sources block: { title?, items: [{ title, detail?, url?, quote?, preview? }] }, folded by default.
// An item with `preview` ({ title, subtitle, text, image?, highlight? }) gets a "Show in document" button that opens
// the passage in the side pane (the page picture with the passage highlighted, or its words).
export function renderSources(b, ctx) {
  const d = b.payload?.data ?? {};
  const html = sourcesHtml(d, typeof ctx?.openSource === 'function');
  if (!html || typeof ctx?.openSource !== 'function' || typeof document === 'undefined') return html;
  const wrap = document.createElement('div');
  wrap.innerHTML = html;
  const items = Array.isArray(d) ? d : d.items;
  wrap.addEventListener('click', (ev) => {
    const btn = ev.target.closest?.('[data-source]');
    if (btn) ctx.openSource(items[Number(btn.dataset.source)]?.preview);
  });
  return wrap;
}

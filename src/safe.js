export function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

// Only web, mail and in-page addresses may be used in links and media.
// Anything else (javascript:, vbscript:, unknown schemes) is dropped.
export function safeUrl(value, { allowData = false, allowBlob = true } = {}) {
  const url = String(value ?? '').trim();
  if (!url) return '';
  // Strip characters browsers ignore inside a scheme, e.g. "java\tscript:".
  const plain = url.replace(/[\u0000- \u007f-\u009f]/g, '').toLowerCase();
  if (/^(https?:|mailto:)/.test(plain)) return url;
  if (allowBlob && plain.startsWith('blob:')) return url;
  if (allowData && /^data:(image\/(png|jpe?g|gif|webp|avif|bmp)|audio\/|video\/)/.test(plain)) return url;
  if (/^[a-z][a-z0-9+.-]*:/.test(plain)) return '';
  return url; // relative address on the same site
}

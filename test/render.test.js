import { it } from 'node:test';
import assert from 'node:assert/strict';
import { renderMarkdown, safeUrl, tableHtml, renderSources, RendererRegistry } from '../src/index.js';

it('formats common Markdown', () => {
  const html = renderMarkdown(
    '## Leave\n\nYou get **180 days** of *paid* leave.\n\n- Rule 43\n- Rule 44\n\n| Case | Days |\n|---|---|\n| Delivery | 180 |\n\n```js\nx < 1\n```',
  );
  assert.match(html, /<h4>Leave<\/h4>/);
  assert.match(html, /<strong>180 days<\/strong>/);
  assert.match(html, /<em>paid<\/em>/);
  assert.match(html, /<ul><li>Rule 43<\/li><li>Rule 44<\/li><\/ul>/);
  assert.match(html, /<td>Delivery<\/td><td>180<\/td>/);
  assert.match(html, /<code>x &lt; 1<\/code>/);
});

it('never lets markup or script links through', () => {
  const attacks = [
    '<script>alert(1)</script>',
    '<img src=x onerror=alert(1)>',
    '[click](javascript:alert(1))',
    '[click](JaVaScRiPt:alert(1))',
    '[click](java\tscript:alert(1))',
    '[x](data:text/html,<script>alert(1)</script>)',
    '**<b onmouseover=alert(1)>hi</b>**',
    '`<svg onload=alert(1)>`',
    '| a |\n|---|\n| <iframe src=x> |',
  ];
  for (const a of attacks) {
    const html = renderMarkdown(a);
    assert.ok(!/<(script|img|iframe|svg|b )/i.test(html), a + ' → ' + html);
    assert.ok(!/href="(javascript|data)/i.test(html), a + ' → ' + html);
  }
  assert.match(renderMarkdown('[Policy](https://example.com/a?b=1&c=2)'), /href="https:\/\/example.com\/a\?b=1&amp;c=2"/);
});

it('only allows safe addresses', () => {
  for (const ok of ['https://a.b/c', 'http://x', 'mailto:a@b.c', '/files/1', 'blob:https://a/b'])
    assert.equal(safeUrl(ok), ok);
  for (const bad of ['javascript:alert(1)', ' JAVASCRIPT:x', 'vbscript:x', 'java\nscript:x', 'file:///c:/x'])
    assert.equal(safeUrl(bad), '');
  assert.equal(safeUrl('data:text/html,x', { allowData: true }), '');
  assert.ok(safeUrl('data:image/png;base64,AAAA', { allowData: true }));
});

it('draws and sorts tables', () => {
  const data = {
    title: 'Leave',
    columns: [{ field: 'case', title: 'Case' }, { field: 'days', title: 'Days', type: 'number' }],
    rows: [{ case: 'Delivery', days: 180 }, { case: '<b>Miscarriage</b>', days: 45 }],
  };
  const html = tableHtml(data, { sortBy: 'days', dir: 1 });
  assert.ok(html.indexOf('45') < html.indexOf('180'));
  assert.match(html, /&lt;b&gt;Miscarriage/);
  assert.match(tableHtml({ rows: Array.from({ length: 250 }, (_, i) => ({ n: i })) }), /Showing 200 of 250 rows/);
});

it('lists sources and drops unsafe links', () => {
  const html = renderSources({
    payload: { data: { items: [{ title: 'Rule 43', detail: 'page 12', url: 'javascript:x' }, { title: 'Rule 44', url: 'https://a.b' }] } },
  });
  assert.match(html, /Sources \(2\)/);
  assert.ok(!html.includes('javascript'));
  assert.match(html, /href="https:\/\/a.b"/);
});

it('offers "Show in document" for sources with a preview, and folds notices', async () => {
  const { sourcesHtml } = await import('../src/renderers.js');
  const d = { items: [{ title: 'Clause 4.1', detail: 'policy.pdf, page 3', quote: 'Returns within 30 days.', preview: { text: 'Returns within 30 days.' } },
                      { title: 'Plain', detail: 'x' }] };
  const html = sourcesHtml(d, true);
  assert.equal((html.match(/data-source=/g) || []).length, 1);
  assert.match(html, /data-source="0"/);
  assert.ok(!sourcesHtml(d, false).includes('Show in document'));  // no button when the window can't show it
  const r = new RendererRegistry();
  assert.match(r.render({ type: 'notice', payload: { data: { title: 'How this was worked out', text: 'a', collapsed: true } } }), /^<details class="uc-notice/);
  assert.match(r.render({ type: 'notice', payload: { data: { title: 'Note', text: 'a' } } }), /^<div class="uc-notice/);
});

it('never draws raw HTML or unsafe images', () => {
  const r = new RendererRegistry();
  assert.ok(!r.render({ type: 'html', payload: { data: '<img src=x onerror=1>' } }).includes('<img'));
  assert.ok(!r.render({ type: 'image', payload: { uri: 'javascript:alert(1)' } }).includes('<img'));
  assert.match(r.render({ type: 'markdown', payload: { data: 'hi' } }), /uc-md/);
});

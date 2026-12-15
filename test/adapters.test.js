import { it } from 'node:test';
import assert from 'node:assert/strict';
import { CallbackAdapter, RestAdapter, normalizeReply, buildUserMessage, blocks } from '../src/index.js';

it('accepts plain text, {text}, {blocks} and common AI reply shapes', () => {
  assert.equal(normalizeReply('hi').blocks[0].type, 'markdown');
  assert.equal(normalizeReply({ text: 'hi' }).blocks[0].payload.data, 'hi');
  assert.equal(normalizeReply({ choices: [{ message: { content: 'yo' } }] }).blocks[0].payload.data, 'yo');
  const r = normalizeReply(blocks.reply([blocks.markdown('a'), blocks.sources([{ title: 'R1' }])]));
  assert.deepEqual(r.blocks.map((b) => [b.type, b.order]), [['markdown', 0], ['sources', 1]]);
  assert.throws(() => normalizeReply({ blocks: [{ type: 'x' }] }), /typed block/);
  assert.throws(() => normalizeReply(42));
});

it('sends a form back once, with its values, and adds the reply', async () => {
  const seen = [];
  const api = new CallbackAdapter({
    onSendMessage: () =>
      blocks.reply([blocks.form({ title: 'Details', fields: [{ id: 'n', label: 'Children', type: 'number' }] })]),
    onAction: (action) => {
      seen.push(action);
      return 'You get 180 days.';
    },
  });
  const chat = await api.createChat('t');
  const reply = await api.sendMessage(chat.id, buildUserMessage('how long?'));
  const form = reply.blocks[0];
  await api.performAction(chat.id, { blockId: form.id, actionId: 'submit', values: { n: 1 } });
  assert.deepEqual(seen[0].values, { n: 1 });
  const log = await api.getMessages(chat.id);
  assert.equal(log.length, 3);
  assert.equal(log[1].blocks[0].status, 'Submitted');
  assert.equal(log[1].blocks[0].payload.data.fields[0].value, 1);
  assert.equal(log[2].blocks[0].payload.data, 'You get 180 days.');
  await assert.rejects(
    api.performAction(chat.id, { blockId: form.id, actionId: 'submit', values: { n: 2 } }),
    /already sent/,
  );
});

it('posts messages and actions as JSON and shows server errors plainly', async () => {
  const calls = [];
  globalThis.fetch = async (url, init) => {
    calls.push([url, JSON.parse(init.body), init.headers]);
    if (calls.length === 2)
      return new Response(JSON.stringify({ detail: 'Key expired' }), {
        status: 401,
        headers: { 'content-type': 'application/json' },
      });
    return new Response(JSON.stringify({ text: 'ok' }), { headers: { 'content-type': 'application/json' } });
  };
  const api = new RestAdapter({ baseUrl: '/chat', headers: async () => ({ Authorization: 'Bearer t' }) });
  const chat = await api.createChat('t');
  await api.sendMessage(chat.id, buildUserMessage('hello'));
  assert.equal(calls[0][1].type, 'message');
  assert.equal(calls[0][1].text, 'hello');
  assert.equal(calls[0][2].Authorization, 'Bearer t');
  await assert.rejects(api.sendMessage(chat.id, buildUserMessage('again')), /Key expired/);
});

it('loads assets relative to the chat endpoint with the same key', async () => {
  const seen = [];
  globalThis.fetch = async (url, init) => {
    seen.push([url, init.headers.Authorization]);
    return new Response(new Blob(['img']), { status: 200 });
  };
  globalThis.URL.createObjectURL ??= () => 'blob:test';
  const api = new RestAdapter({ baseUrl: 'https://app.example/v1/chat', headers: { Authorization: 'Bearer k' } });
  assert.ok((await api.fetchAsset('pages/src_01/9')).startsWith('blob:'));
  assert.deepEqual(seen[0], ['https://app.example/v1/pages/src_01/9', 'Bearer k']);
  await assert.rejects(api.fetchAsset('javascript:alert(1)'), /Not a web address/);
});

it('builds file blocks for attachments', () => {
  const m = buildUserMessage('see file', [{ name: 'rules.pdf', type: 'application/pdf', size: 2048 }]);
  assert.equal(m.blocks.length, 2);
  assert.equal(m.blocks[1].category, 'document');
  assert.equal(m.blocks[1].metadata.filename, 'rules.pdf');
});

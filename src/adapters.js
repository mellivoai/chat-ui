// How the widget talks to a backend.
//
// ApiAdapter      the interface; subclass it for full persistence (accounts, history).
// CallbackAdapter keeps chats in browser memory and calls your functions to answer.
// RestAdapter     a CallbackAdapter that POSTs every message and form action as JSON.

export class ApiAdapter {
  async getCurrentUser() {
    throw new Error('Not implemented');
  }
  async listProjects() {
    throw new Error('Not implemented');
  }
  async createProject(_name) {
    throw new Error('Not implemented');
  }
  async listChats() {
    throw new Error('Not implemented');
  }
  async createChat(_title, _projectId) {
    throw new Error('Not implemented');
  }
  async getMessages(_chatId) {
    throw new Error('Not implemented');
  }
  async sendMessage(_chatId, _message) {
    throw new Error('Not implemented');
  }
  async performAction(_chatId, _action) {
    throw new Error('Not implemented');
  }
}

let sequence = 0;
export function uid() {
  return globalThis.crypto?.randomUUID?.() ?? 'local-' + Date.now() + '-' + ++sequence;
}

function fileBlock(f, order) {
  const mime = (f.type || '').toLowerCase();
  const [primary, sub = ''] = mime.split('/');
  const ext = (f.name?.split('.').pop() || '').toLowerCase();
  const type = sub.split('+')[0].replace(/^x-/, '') || ext || 'unknown';
  const category =
    { image: 'image', audio: 'audio', video: 'video', text: 'text' }[primary] ||
    (type === 'pdf' ? 'document' : 'other');
  return {
    id: uid(),
    order,
    category,
    type,
    mimeType: mime || 'application/octet-stream',
    payload: { kind: 'inline', data: f.name },
    metadata: { filename: f.name, sizeBytes: f.size },
  };
}

// The message the widget sends for typed text plus attached files.
// detect(text) may return { type, category } to label the text block.
export function buildUserMessage(text, files = [], detect) {
  const textBlocks = text
    ? [
        {
          id: uid(),
          order: 0,
          category: 'text',
          type: 'text',
          ...detect?.(text),
          payload: { kind: 'inline', data: text },
        },
      ]
    : [];
  return {
    specVersion: '1.1.0',
    id: uid(),
    role: 'user',
    timestamp: new Date().toISOString(),
    blocks: [...textBlocks, ...files.map((f, i) => fileBlock(f, textBlocks.length + i))],
  };
}

function extractReply(reply) {
  if (typeof reply === 'string') return { text: reply };
  if (!reply || typeof reply !== 'object') return reply;
  if (Array.isArray(reply.blocks) || typeof reply.text === 'string') return reply;
  const candidate =
    reply.choices?.[0]?.message?.content ??
    reply.candidates?.[0]?.content?.parts?.[0]?.text ??
    reply.message ??
    reply.answer ??
    reply.response ??
    reply.output ??
    reply.content;
  if (typeof candidate === 'string') return { text: candidate };
  if (candidate && Array.isArray(candidate.blocks)) return candidate;
  return reply;
}

// Turn any accepted reply shape into a full assistant message.
// Plain strings become a Markdown block.
export function normalizeReply(reply) {
  reply = extractReply(reply);
  if (!reply || (!Array.isArray(reply.blocks) && typeof reply.text !== 'string'))
    throw Error('Expected text or a message with blocks');
  const blocks = reply.blocks ?? [
    { type: 'markdown', category: 'text', payload: { kind: 'inline', data: reply.text } },
  ];
  return {
    id: reply.id ?? uid(),
    timestamp: reply.timestamp ?? new Date().toISOString(),
    specVersion: reply.specVersion ?? '1.1.0',
    role: 'assistant',
    interaction: reply.interaction,
    context: reply.context,
    blocks: blocks.map((block, order) => {
      if (!block?.payload || typeof block.type !== 'string')
        throw Error('Expected a typed block with a payload');
      return { ...block, id: block.id ?? uid(), order };
    }),
  };
}

export class CallbackAdapter extends ApiAdapter {
  constructor({ onSendMessage, onAction, user = { id: 'local', name: 'You' } }) {
    super();
    this.send = onSendMessage;
    this.act = onAction;
    this.user = user;
    this.projects = [];
    this.chats = [];
    this.logs = new Map();
  }
  async getCurrentUser() {
    return this.user;
  }
  async listProjects() {
    return [...this.projects];
  }
  async createProject(name) {
    const project = { name, id: uid(), pinned: false };
    this.projects.push(project);
    return project;
  }
  async updateProject(id, patch = {}) {
    const project = this.projects.find((p) => p.id === id);
    if (!project) throw Error('Unknown project');
    if (typeof patch.name === 'string' && patch.name.trim()) project.name = patch.name.trim();
    if (typeof patch.pinned === 'boolean') project.pinned = patch.pinned;
    return { ...project };
  }
  async deleteProject(id) {
    const idx = this.projects.findIndex((p) => p.id === id);
    if (idx === -1) throw Error('Unknown project');
    this.projects.splice(idx, 1);
    for (const c of this.chats) if (c.projectId === id) c.projectId = null;
  }
  async listChats() {
    return [...this.chats];
  }
  async createChat(title, projectId = null) {
    const chat = { id: uid(), title, projectId, pinned: false };
    this.chats.unshift(chat);
    this.logs.set(chat.id, []);
    return chat;
  }
  async updateChat(id, patch = {}) {
    const chat = this.chats.find((c) => c.id === id);
    if (!chat) throw Error('Unknown chat');
    if (typeof patch.title === 'string' && patch.title.trim()) chat.title = patch.title.trim();
    if (typeof patch.pinned === 'boolean') chat.pinned = patch.pinned;
    if ('projectId' in patch) chat.projectId = patch.projectId ?? null;
    return { ...chat };
  }
  async deleteChat(id) {
    const idx = this.chats.findIndex((c) => c.id === id);
    if (idx === -1) throw Error('Unknown chat');
    this.chats.splice(idx, 1);
    this.logs.delete(id);
  }
  async getMessages(id) {
    return structuredClone(this.logs.get(id) ?? []);
  }
  async truncateMessages(id, count) {
    const log = this.logs.get(id);
    if (log) log.length = Math.max(0, Math.min(log.length, count));
  }
  async sendMessage(chatId, message) {
    const reply = normalizeReply(await this.send(message, { chatId, history: this.logs.get(chatId) ?? [] }));
    this.logs.get(chatId).push(structuredClone(message), reply);
    return reply;
  }
  async performAction(chatId, action) {
    const log = this.logs.get(chatId) ?? [];
    const block = log
      .filter((m) => m.role === 'assistant')
      .flatMap((m) => m.blocks)
      .find((b) => b.id === action.blockId);
    if (!block || block.status) throw Error('This form was already sent');
    const type = block.actions?.find((a) => a.id === action.actionId)?.type;
    if (!this.act && type !== 'cancel') throw Error('Configure onAction to handle forms.');
    const result = await this.act?.(structuredClone(action), { chatId, block: structuredClone(block) });
    const reply = result == null ? null : normalizeReply(result);
    if (block.type === 'form') {
      block.status = type === 'cancel' ? 'Cancelled' : 'Submitted';
      for (const f of block.payload.data.fields) f.value = action.values[f.id];
    }
    if (reply) log.push(reply);
  }
}

// POSTs JSON to one endpoint:
//   { type: 'message', chatId, message, text }
//   { type: 'action',  chatId, action: { blockId, actionId, values } }
// and accepts plain text, { text }, or { blocks: [...] } back (204 for "nothing to say").
export class RestAdapter extends CallbackAdapter {
  constructor({ baseUrl, headers = {}, credentials, user, formatRequest, parseResponse }) {
    if (!baseUrl) throw Error('Provide a chat endpoint URL');
    async function post(payload) {
      const body = formatRequest ? formatRequest(payload) : payload;
      const res = await fetch(baseUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(typeof headers === 'function' ? await headers() : headers) },
        credentials,
        body: JSON.stringify(body),
      });
      if (!res.ok) {
        let detail = '';
        try {
          const j = await res.json();
          detail = typeof j?.detail === 'string' ? j.detail : j?.error ?? '';
        } catch {}
        throw Error(detail || 'The chat service did not answer (HTTP ' + res.status + ')');
      }
      if (res.status === 204) return null;
      const raw = res.headers.get('content-type')?.includes('json') ? await res.json() : await res.text();
      return parseResponse ? parseResponse(raw, payload) : raw;
    }
    // Addresses the server sends (a page picture of a source…) are relative to the chat endpoint and are fetched with the
    // same headers and credentials, so they work through a forwarding server and with API keys.
    const fetchAsset = async (uri) => {
      const base = new URL(baseUrl, globalThis.location?.href ?? 'http://localhost/');
      const url = new URL(uri, base);
      if (!/^https?:$/.test(url.protocol)) throw Error('Not a web address');
      const res = await fetch(url.href, { headers: typeof headers === 'function' ? await headers() : headers, credentials });
      if (!res.ok) throw Error('Could not load (HTTP ' + res.status + ')');
      return URL.createObjectURL(await res.blob());
    };
    super({
      user,
      onSendMessage: (message, { chatId }) => {
        const text = message.blocks
          .filter((b) => typeof b.payload?.data === 'string' && !b.metadata?.filename)
          .map((b) => b.payload.data)
          .join('\n');
        return post({ type: 'message', chatId, message, text });
      },
      onAction: (action, { chatId }) => post({ type: 'action', chatId, action }),
    });
    this.fetchAsset = fetchAsset;
  }
}

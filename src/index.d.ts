// Type declarations for @mellivo/chat-ui (the library itself is plain JavaScript).

export type Block = {
  id?: string;
  type: string;
  category?: string;
  format?: string;
  payload: { kind?: 'inline' | 'external_ref' | 'stream'; data?: unknown; uri?: string };
  metadata?: Record<string, unknown>;
  actions?: { id: string; label: string; type: 'submit' | 'cancel' }[];
  status?: string;
};
export type Reply = string | { text: string } | { blocks: Block[]; context?: Record<string, unknown> };
export type FormAction = { blockId: string; actionId: string; values: Record<string, unknown> };

export interface ChatOptions {
  container: string | HTMLElement;
  api?: {
    baseUrl: string;
    headers?: Record<string, string> | (() => Promise<Record<string, string>> | Record<string, string>);
    credentials?: RequestCredentials;
  };
  onSendMessage?: (message: { blocks: Block[] }, ctx: { chatId: string; history: unknown[] }) => Promise<Reply> | Reply;
  onAction?: (action: FormAction, ctx: { chatId: string; block: Block }) => Promise<Reply | null> | Reply | null;
  apiAdapter?: unknown;
  appName?: string;
  welcome?: string;
  placeholder?: string;
  footnote?: string;
  suggestions?: (string | { label: string; prompt: string })[];
  theme?: 'light' | 'dark' | { mode?: 'light' | 'dark'; primaryColor?: string };
  height?: string;
  features?: { projects?: boolean; chatHistory?: boolean; attachments?: boolean; voice?: boolean; adaptiveComposer?: boolean };
  speechLang?: string;
  injectStyles?: boolean;
  plugins?: unknown[];
  loadEditor?: () => Promise<unknown>;
}

export class ChatUI {
  constructor(options: ChatOptions);
  mount(): Promise<void>;
  destroy(): void;
  use(plugin: { id: string; install: (ctx: { controls: unknown; renderers: unknown; detectors: unknown }) => void | (() => void) }): this;
}
export { ChatUI as UniversalChatUI };
export function defineChatElement(tag?: string): CustomElementConstructor;
export function renderMarkdown(text: string): string;
export function escapeHtml(text: unknown): string;
export function safeUrl(url: unknown, opts?: { allowData?: boolean; allowBlob?: boolean }): string;
export const blocks: {
  markdown(text: string): Block;
  text(text: string): Block;
  notice(text: string, opts?: { tone?: 'info' | 'warning' | 'error' | 'success'; title?: string }): Block;
  table(t: { title?: string; columns: (string | { field: string; title?: string; type?: 'number' })[]; rows: Record<string, unknown>[] }): Block;
  sources(items: { title: string; detail?: string; url?: string; quote?: string;
    preview?: { title?: string; subtitle?: string; text?: string; image?: string; highlight?: [number, number, number, number] } }[],
    opts?: { title?: string }): Block;
  code(text: string, language?: string): Block;
  form(f: { title?: string; description?: string; fields: Record<string, unknown>[]; submitLabel?: string; cancelLabel?: string; required?: boolean }): Block;
  reply(blocks: Block[], extra?: Record<string, unknown>): { blocks: Block[] };
};

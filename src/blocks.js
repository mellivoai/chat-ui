// Helpers that build reply blocks. They are plain objects, so a server can
// produce the same JSON in any language; see specifications/ for the format.
import { uid } from './adapters.js';

const block = (type, data, extra = {}) => ({
  id: extra.id ?? uid(),
  type,
  category: extra.category ?? (type === 'form' ? 'interactive' : type === 'table' ? 'structured_data' : 'text'),
  payload: { kind: 'inline', data },
  ...extra,
});

export const markdown = (text, extra) => block('markdown', String(text ?? ''), extra);
export const text = (value, extra) => block('text', String(value ?? ''), extra);
export const notice = (textValue, { tone = 'info', title } = {}, extra) =>
  block('notice', { text: textValue, tone, title }, extra);
export const table = ({ title, columns, rows }, extra) => block('table', { title, columns, rows }, extra);
export const sources = (items, { title } = {}, extra) => block('sources', { title, items }, extra);
export const code = (value, language = 'code', extra) =>
  block('code', String(value ?? ''), { format: language, category: 'programming_language', ...extra });

// A form: fields use the control types in src/controls.js.
export function form({ title, description, fields, submitLabel = 'Send', cancelLabel, required = false }, extra) {
  const actions = [{ id: 'submit', label: submitLabel, type: 'submit' }];
  if (cancelLabel && !required) actions.push({ id: 'cancel', label: cancelLabel, type: 'cancel' });
  return block('form', { title, description, isrequired: required, fields }, { actions, ...extra });
}

// A whole assistant reply.
export const reply = (blocks, extra = {}) => ({ blocks, ...extra });

# @mellivo/chat-ui

A chat window you can put on any web page, in a React app or on plain HTML.
Answers can be more than text. The server can send:

- **formatted text** (Markdown), **tables** you can sort, **sources**, coloured **notices** and code;
- **forms** that ask the person for missing details, with drop-downs, Yes/No buttons, numbers,
  dates, ratings and more. Every field is checked before anything is sent.

Plain JavaScript with **no dependencies** and an MIT licence. It works on pages with a strict
Content-Security-Policy because it uses no inline scripts.

Based on the Universal Content UI by a Mellivo intern; see [NOTICE.md](NOTICE.md) for
what was kept and changed.

## Try it

```powershell
npm test                # 16 tests, Node 20+
npm run demo            # then open http://127.0.0.1:8097/examples/
```

The demo uses a pretend backend: ask "Am I eligible for maternity leave?", fill in the form,
and you get an answer with a table and sources.

## Install

```powershell
npm install github:mellivoai/chat-ui#v0.1.0
```

## Use

### Connect to a chat endpoint

```js
import { ChatUI } from '@mellivo/chat-ui';

const chat = new ChatUI({
  container: '#chat',
  appName: 'Leave assistant',
  theme: { mode: 'dark', primaryColor: '#7c8cff' },
  welcome: 'Ask about your leave',
  suggestions: ['Am I eligible for maternity leave?'],
  api: { baseUrl: '/chat', headers: async () => ({ Authorization: 'Bearer …' }) },
});
await chat.mount();
// chat.destroy() when you remove it
```

The endpoint receives JSON:

```json
{ "type": "message", "chatId": "…", "text": "Am I eligible?", "message": { "blocks": [ … ] } }
{ "type": "action",  "chatId": "…", "action": { "blockId": "…", "actionId": "submit", "values": { "children": 2 } } }
```

and answers with plain text, `{ "text": "…" }` (shown as Markdown), or `{ "blocks": [ … ] }`.
Keep secret keys on your server, not in the page.

### Or answer in JavaScript

```js
import { ChatUI, blocks as b } from '@mellivo/chat-ui';

new ChatUI({
  container: '#chat',
  onSendMessage: async (message, { history }) =>
    b.reply([
      b.markdown('I need a few details.'),
      b.form({
        title: 'A few details',
        submitLabel: 'Work it out',
        fields: [
          { id: 'gender', label: 'Gender', type: 'segmented', options: ['female', 'male'], required: true },
          { id: 'children', label: 'Surviving children', type: 'number', min: 0, integer: true, required: true },
        ],
      }),
    ]),
  onAction: async ({ values }) =>
    b.reply([b.markdown(`You get **180 days**.`), b.sources([{ title: 'Rule 43', detail: 'page 41' }])]),
}).mount();
```

### As an HTML element

```html
<script type="module">
  import { defineChatElement } from './node_modules/@mellivo/chat-ui/src/index.js';
  defineChatElement();
</script>
<mellivo-chat api-url="/chat" theme="dark" app-name="Assistant" height="600px"></mellivo-chat>
```

## Options

| Option | Default | |
|---|---|---|
| `container` | (required) | Element or CSS selector. |
| `api` / `onSendMessage` + `onAction` / `apiAdapter` | (one of these is required) | The backend. Subclass `ApiAdapter` to keep history on your server. |
| `appName`, `welcome`, `placeholder`, `footnote` | | Texts. |
| `suggestions` | `[]` | Starter questions (strings or `{ label, prompt }`). |
| `theme` | `light` | `'dark'`, or `{ mode, primaryColor }`. |
| `height` | `100dvh` | CSS height. |
| `features` | `{ chatHistory: true, projects: false, attachments: false, voice: true, adaptiveComposer: false }` | Turn parts of the window on or off. |
| `speechLang` | `en-US` | Voice input language, e.g. `hi-IN`, `mr-IN`. |
| `controlRegistry`, `rendererRegistry`, `plugins` | | Add your own controls and block types. |
| `loadEditor` | | Optional `() => import(...)` for a code editor in file previews. |
| `injectStyles` | `true` | Set `false` when you add `styles.css` yourself, e.g. with a bundler: `import css from '@mellivo/chat-ui/styles.css?inline'` (Vite) into a `<style>` inside a shadow root, which also keeps your page's styles and the chat's apart. |

TypeScript declarations are included (`src/index.d.ts`).

## Formats

- Reply blocks and the form round trip: [specifications/blocks.md](specifications/blocks.md)
- JSON schemas for messages, blocks, forms, fields and buttons: [specifications/](specifications/)

**Form fields** (`type`): `text`, `email`, `url`, `tel`, `date`, `time`, `datetime-local`, `month`,
`number`, `color`, `checkbox`, `textarea`, `select` (searchable), `radio`, `segmented`, `yes-no`,
`toggle`, `multi-select`, `range`, `rating`, `currency`, `percentage`, `date-range`.
Options can be strings or `{ value, label }`. Settings: `required`, `min`, `max`, `step`, `integer`,
`unit`, `pattern`, `patternMessage`, `maxLength`, `placeholder`, `help`.

People can also fill a form by typing, e.g. *"Gender: female, children 2"*.

## Add your own

```js
chat.use({
  id: 'priority',
  install({ controls, renderers }) {
    controls.register('priority', {
      render: (field, value) => '<input type="number" min="1" max="3">',
      validate: (value) => (['1', '2', '3'].includes(String(value)) ? '' : 'Choose 1 to 3'),
    });
    renderers.register('chart', (block) => myChart(block.payload.data)); // return a DOM node
  },
});
```

Escape any text you put into HTML (`escapeHtml`) and pass addresses through `safeUrl`.

## Safety

- Text from the server is always escaped; raw HTML is shown as text.
- Links, images and previews accept only web, mail, blob or same-site addresses.
- No inline event handlers. Forms are checked in the browser, **and must be checked again on the server**.

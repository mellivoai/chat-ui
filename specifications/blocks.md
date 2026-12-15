# Reply blocks

A reply is `{ "blocks": [ ... ] }`. Each block is
`{ "id", "type", "category", "payload": { "kind": "inline", "data": ... } }`
(see `content-block.schema.json`). A plain string or `{ "text": "..." }` is also
accepted and shown as Markdown.

| type | payload.data | Shows |
|---|---|---|
| `markdown` | Markdown text | Headings, bold, italic, lists, quotes, code, tables and links (web and mail addresses only). Raw HTML is shown as text. |
| `text` | text | Plain text, line breaks kept. |
| `table` | `{ title?, columns: [{ field, title?, type?: "number" }], rows: [{...}] }` | A table you can sort by clicking a heading. First 200 rows. |
| `sources` | `{ title?, items: [{ title, detail?, url?, quote?, preview? }] }` | A folded "Sources (n)" list. An item with `preview: { title, subtitle, text, image?, highlight? }` gets a "Show in document" button: the side pane shows `image` (an address relative to the chat endpoint, loaded with the same key) with the `highlight` box ([left, top, right, bottom] as 0-1 of the picture) marked, and `text`. |
| `notice` | `{ text, tone?: info, warning, error or success, title?, collapsed? }` | A coloured note; with `collapsed: true` only the title shows until opened. |
| `form` | `{ title?, description?, isrequired?, fields: [...] }` plus `actions` on the block | An input form. See `form.schema.json` and `control.schema.json`. |
| `code`, `sql`, `json` | text (`format` on the block names the language) | A code block with a Copy button. |
| `image`, `audio`, `video` | `payload.uri` | Media from web, blob or same-site addresses. |
| `file` | `metadata: { filename, sizeBytes }` | A file card that opens the preview pane. |

## Form round trip

1. The server replies with a `form` block, for example:

```json
{
  "blocks": [
    {
      "type": "form",
      "category": "interactive",
      "payload": {
        "kind": "inline",
        "data": {
          "title": "A few details",
          "fields": [
            { "id": "gender", "label": "Gender", "type": "segmented", "options": ["female", "male"], "required": true },
            { "id": "children", "label": "Surviving children", "type": "number", "min": 0, "integer": true, "required": true }
          ]
        }
      },
      "actions": [ { "id": "submit", "label": "Work it out", "type": "submit" } ]
    }
  ]
}
```

2. The person fills it in. The widget checks each field before it sends anything.
3. The widget posts `{ "type": "action", "chatId", "action": { "blockId", "actionId": "submit", "values": { "gender": "female", "children": 2 } } }`.
   Numbers arrive as numbers, yes-no as `true`/`false`, multi-select as a list.
4. The server checks the values again (never trust the browser) and replies
   with the answer blocks, or `204` for no reply. The form is then locked and shows "Submitted".

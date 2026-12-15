# Where this code comes from

This library started from **Universal Content UI 1.0.2**
(npm `@vinayyadav04091999/universal-content-ui`, source
<https://github.com/vinaymellivo-cell/Generic-UI>), MIT licensed, written by an
intern at Mellivo.

## Kept (adapted)

- The chat window: sidebar and history, composer, Stop, voice input, copy,
  regenerate and edit, scroll and jump rail, file preview pane (`src/chat.js`).
- The form system: drafts, typed-text filling ("Gender: female"), checks,
  submit and cancel actions, the composer that turns into the current field
  (`src/forms.js`).
- The message and block format (`specifications/`), the callback and REST
  adapters (`src/adapters.js`), the web component (`src/element.js`), the Office
  file preview (`src/preview.js`) and the stylesheet (`src/styles.css`).

## Changed

- **Controls rebuilt** (`src/controls.js`): about 60 of the original 90 controls
  were placeholders, such as a signature pad that only stored "signed" or a captcha that was a
  text box. They are gone. The real ones remain, and choice, yes/no, toggle, multi-select,
  rating, currency, percentage and date-range controls were rewritten.
- **No inline event handlers**, so the widget works on pages with a strict
  Content-Security-Policy.
- **Address checks** (`src/safe.js`): links, images and preview frames only
  accept web, mail, blob or same-site addresses. A server-sent
  `javascript:` address could previously run code in the preview pane.
- **Options** may be `{ value, label }` as well as plain strings.
- **New blocks**: `markdown` (our own small, dependency-free renderer that escapes
  everything first), `table` (sortable), `sources` and `notice`.
- **Removed**: the bundled pdf.js, ECharts, Tabulator, CodeMirror, Marked,
  DOMPurify and highlight.js (about 9 MB, several under Apache, BSD or MPL
  licences), the demo/mock adapter and the dependency on
  `universal-content-core`. Code previews can use an editor you supply through
  `loadEditor`.

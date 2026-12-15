// Adds the stylesheet next to the chat (inside its Shadow DOM when there is one).
// Bundlers such as Vite turn this URL into an asset automatically.
const url = new URL('./styles.css', import.meta.url).href;

export function ensureStyles(container) {
  const root = container.getRootNode();
  const target = root.head ?? (root.host ? root : container.ownerDocument.head);
  if ([...target.querySelectorAll('link[rel=stylesheet]')].some((node) => node.href === url)) return;
  const sheet = document.createElement('link');
  sheet.rel = 'stylesheet';
  sheet.href = url;
  target.append(sheet);
}

import { ChatUI } from './chat.js';

// <mellivo-chat api-url="/chat" theme="dark" app-name="Assistant" height="600px">
// Set element.options (any ChatUI option) before adding it to the page for more control.
// Registering is explicit so importing the library in Node has no side effects.
export function defineChatElement(tag = 'mellivo-chat') {
  if (customElements.get(tag)) return customElements.get(tag);
  class ChatElement extends HTMLElement {
    constructor() {
      super();
      this.attachShadow({ mode: 'open' });
      this.options ??= {};
    }
    use(plugin) {
      this.chat?.use(plugin);
      this.options = { ...this.options, plugins: [...(this.options.plugins ?? []), plugin] };
      return this;
    }
    connectedCallback() {
      const endpoint = this.getAttribute('api-url');
      const height = this.getAttribute('height');
      if (height && CSS.supports('height', height)) this.style.height = height;
      const container = document.createElement('div');
      container.className = 'uc-host';
      container.style.height = '100%';
      this.shadowRoot.replaceChildren(container);
      this.chat = new ChatUI({
        appName: this.getAttribute('app-name') || undefined,
        api: endpoint ? { baseUrl: endpoint } : undefined,
        theme: this.getAttribute('theme') || 'light',
        placeholder: this.getAttribute('placeholder') || undefined,
        ...this.options,
        container,
      });
      const chat = this.chat;
      this.ready = chat.mount().catch((error) => {
        if (this.chat === chat) throw error;
      });
    }
    disconnectedCallback() {
      this.chat?.destroy?.();
      this.chat = null;
    }
  }
  customElements.define(tag, ChatElement);
  return ChatElement;
}

// The original package's name for the same function.
export const defineUniversalChat = (tag = 'universal-chat') => defineChatElement(tag);

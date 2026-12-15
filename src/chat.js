import { CallbackAdapter, RestAdapter, buildUserMessage } from './adapters.js';
import { ensureStyles } from './styles.js';
import { RendererRegistry } from './renderers.js';
import { escapeHtml as e, safeUrl } from './safe.js';
import { Draft, renderForm, ControlRegistry } from './forms.js';
import { optionOf } from './controls.js';
import { previewOfficeFile } from './preview.js';
import { TextDetectors } from './detectors.js';

// Block types this library draws itself. Older configs listed them as plugins.
const BUILT_IN = new Set(['markdown', 'table', 'form', 'highlight', 'chart', 'pdf', 'editor', 'code-editor']);
const paths = {
  panel: 'M3 4h18v16H3z M9 4v16',
  new: 'M12 4H4v16h16v-8 M10 14l1-4 9-9 3 3-9 9z',
  folder: 'M2 6q0-2 2-2h6l2 3h8q2 0 2 2v9q0 2-2 2H4q-2 0-2-2z',
  search: 'M18 10a8 8 0 1 1-16 0 8 8 0 1 1 16 0 M16 16l6 6',
  plus: 'M4 12h16M12 4v16',
  send: 'M12 20V4M5 11l7-7 7 7',
  file: 'M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z M14 2v6h6',
  more: 'M5 12h.01 M12 12h.01 M19 12h.01',
  pin: 'M12 17v5 M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z',
  edit: 'M12 20h9 M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z',
  trash: 'M3 6h18 M8 6V4h8v2 M19 6l-1 14H6L5 6',
  eye: 'M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z M12 12m-3 0a3 3 0 1 0 6 0a3 3 0 1 0-6 0',
  copy: 'M9 9h11v11H9z M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1',
  check: 'M20 6 9 17l-5-5',
  sun: 'M12 3v2 M12 19v2 M4.9 4.9l1.4 1.4 M17.7 17.7l1.4 1.4 M3 12h2 M19 12h2 M4.9 19.1l1.4-1.4 M17.7 6.3l1.4-1.4 M12 8a4 4 0 1 0 0 8a4 4 0 0 0 0-8Z',
  moon: 'M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8Z',
  refresh: 'M3 12a9 9 0 1 0 3-6.7L3 8 M3 3v5h5',
  mic: 'M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z M19 10v2a7 7 0 0 1-14 0v-2 M12 19v3',
  stop: 'M6 6h12v12H6z',
  arrowDown: 'M12 5v14 M5 12l7 7 7-7',
  expand: 'M15 3h6v6 M9 21H3v-6 M21 3l-7 7 M3 21l7-7',
  collapse: 'M4 14h6v6 M20 10h-6V4 M14 10l7-7 M3 21l7-7',
};
const formatSize = (bytes) =>
  typeof bytes !== 'number'
    ? ''
    : bytes < 1024
      ? bytes + ' B'
      : bytes < 1048576
        ? Math.round(bytes / 1024) + ' KB'
        : (bytes / 1048576).toFixed(1) + ' MB';
const icon = (k) =>
  '<svg aria-hidden="true" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="' +
  paths[k] +
  '"/></svg>';
export class ChatUI {
  constructor({
    container,
    apiAdapter,
    api,
    onSendMessage,
    onAction,
    user,
    features = {},
    theme = {},
    height,
    rendererRegistry = new RendererRegistry(),
    plugins = [],
    detectorRegistry,
    controlRegistry = new ControlRegistry(),
    appName = 'Assistant',
    welcome = 'What can I help with?',
    suggestions = [],
    placeholder = 'Ask anything',
    footnote = '',
    speechLang = 'en-US',
    loadEditor,
    injectStyles = true,
  }) {
    // false when the page adds styles.css itself (e.g. a bundler, or a <style> inside a shadow root).
    this.injectStyles = injectStyles;
    this.root =
      typeof container === 'string'
        ? document.querySelector(container)
        : container;
    if (!this.root) throw Error('Chat container not found');
    this.api =
      apiAdapter ??
      (onSendMessage
        ? new CallbackAdapter({ onSendMessage, onAction, user })
        : api
          ? new RestAdapter({ ...api, user: user ?? api.user })
          : null);
    if (!this.api)
      throw Error('Give the chat a backend: apiAdapter, api: { baseUrl } or onSendMessage');
    this.features = {
      projects: false,
      chatHistory: true,
      attachments: false,
      voice: true,
      adaptiveComposer: false,
      ...features,
    };
    this.theme = typeof theme === 'string' ? { mode: theme } : theme;
    this.height = height;
    this.renderers = rendererRegistry;
    this.detectors = detectorRegistry ?? new TextDetectors();
    this.controls = controlRegistry;
    this.welcome = welcome;
    this.suggestions = suggestions;
    this.placeholder = placeholder;
    this.footnote = footnote;
    this.speechLang = speechLang;
    // Optional: () => import('your-codemirror-bundle') for code previews.
    this.loadEditor = loadEditor;
    this.plugins = new Map();
    this.rendererState = new Map();
    this.cleanups = [];
    for (const plugin of plugins) this.use(plugin);
    this.name = appName;
    this.q = (s) => this.root.querySelector(s);
    this.drafts = new Map();
    this.fileCache = new Map();
    this.activePreview = null;
    this.generating = false;
    this.abortGen = null;
    this.recognition = null;
    this.expanded = false;
    this.filesExpanded = false;
    this.filesPanelWidth = 260;
    this.previewPanelWidth = 440;
  }
  use(plugin) {
    if (typeof plugin === 'string') {
      if (BUILT_IN.has(plugin)) return this;
      throw Error('Unknown plugin: ' + plugin);
    }
    if (!plugin?.id || typeof plugin.install !== 'function')
      throw TypeError('Expected plugin id and install');
    if (this.plugins.has(plugin.id)) return this;
    const dispose = plugin.install({
      controls: this.controls,
      renderers: this.renderers,
      detectors: this.detectors,
    });
    this.plugins.set(
      plugin.id,
      typeof dispose === 'function' ? dispose : () => plugin.dispose?.(),
    );
    return this;
  }
  clearRows() {
    for (const cleanup of this.cleanups.splice(0)) cleanup();
  }
  async copyText(text) {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
        return;
      }
    } catch {}
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.cssText = 'position:fixed;opacity:0;pointer-events:none';
    document.body.append(ta);
    ta.select();
    document.execCommand('copy');
    ta.remove();
  }
  bindResizer(handle, panel, { side, min = 200, onStart, onResize } = {}) {
    handle.onpointerdown = (ev) => {
      ev.preventDefault();
      onStart?.();
      const startX = ev.clientX;
      const startW = panel.getBoundingClientRect().width;
      const maxW = Math.max(480, this.q('.uc-shell').clientWidth * 0.6);
      const onMove = (eMove) => {
        const delta =
          side === 'right' ? startX - eMove.clientX : eMove.clientX - startX;
        const next = Math.round(Math.min(maxW, Math.max(min, startW + delta)));
        panel.style.width = next + 'px';
        onResize?.(next);
      };
      const onUp = () => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
      };
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
    };
  }
  async mount() {
    const q = this.q;
    if (this.injectStyles) ensureStyles(this.root);
    this.root.innerHTML =
      '<div class="uc-shell"><aside><header><b>' +
      e(this.name) +
      '</b><button data-toggle aria-label="Close sidebar">' +
      icon('panel') +
      '</button></header><button data-new>' +
      icon('new') +
      'New chat</button><label class="search">' +
      icon('search') +
      '<input type="search" placeholder="Search chats" aria-label="Search chats"></label><nav></nav><div class="account"></div><div class="sidebar-resizer" role="separator" aria-orientation="vertical" aria-label="Resize sidebar"></div></aside><main><header><button data-toggle aria-label="Toggle sidebar">' +
      icon('panel') +
      '</button><strong></strong><small>Mock</small><button type="button" class="theme-toggle" data-theme-toggle aria-label="Toggle dark mode" title="Toggle dark mode"></button></header><div class="chat-stage"><article></article><div class="chat-minimap" aria-label="Chat section navigation" hidden></div><button type="button" class="scroll-bottom" aria-label="Scroll to bottom" title="Scroll to bottom" hidden>' +
      icon('arrowDown') +
      '</button></div><div class="dock"><div role="alert"></div><form novalidate></form><div class="note"></div></div></main><section class="files-panel" aria-label="Uploaded files" hidden></section><div class="nav-menu" hidden></div><dialog><form method="dialog"><h3>New project</h3><input required maxlength="70" placeholder="Project name" aria-label="Project name"><footer><button type="button">Cancel</button><button class="solid">Create</button></footer></form></dialog><dialog class="uc-modal"></dialog></div>';
    const shell = q('.uc-shell');
    shell.dataset.theme = this.theme.mode ?? 'light';
    const themeBtn = q('[data-theme-toggle]');
    const syncThemeBtn = () => {
      const dark = shell.dataset.theme === 'dark';
      themeBtn.innerHTML = icon(dark ? 'sun' : 'moon');
      themeBtn.setAttribute(
        'aria-label',
        dark ? 'Switch to light mode' : 'Switch to dark mode',
      );
      themeBtn.title = dark ? 'Light mode' : 'Dark mode';
    };
    syncThemeBtn();
    themeBtn.onclick = () => {
      shell.dataset.theme = shell.dataset.theme === 'dark' ? 'light' : 'dark';
      syncThemeBtn();
    };
    if (
      this.theme.primaryColor &&
      CSS.supports('color', this.theme.primaryColor)
    )
      shell.style.setProperty('--uc-primary', this.theme.primaryColor);
    if (this.height && CSS.supports('height', this.height))
      shell.style.height = this.height;
    if (!this.features.chatHistory) shell.classList.add('no-history');
    let narrow;
    const resize = () => {
      const next = shell.clientWidth < 760;
      if (narrow !== next) shell.classList.toggle('closed', next);
      narrow = next;
    };
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(shell);
    const closeMenu = (ev) => {
      const menu = q('.nav-menu');
      if (
        menu &&
        !menu.hidden &&
        (!ev || !ev.composedPath().includes(menu))
      )
        menu.hidden = true;
    };
    document.addEventListener('pointerdown', closeMenu);
    const renderSdrop = (wrap, filter = '') => {
      const menu = wrap.querySelector('.uc-sdrop-menu');
      if (!menu) return;
      const all = JSON.parse(wrap.dataset.options || '[]').map(optionOf);
      const qLower = filter.trim().toLowerCase();
      const matched = qLower
        ? all.filter((o) => o.label.toLowerCase().includes(qLower))
        : all;
      const cur = wrap.dataset.value || '';
      menu.innerHTML = matched.length
        ? matched
            .map(
              (o) =>
                '<button type="button" data-opt="' +
                e(o.value) +
                '" class="' +
                (o.value === cur ? 'selected' : '') +
                '">' +
                e(o.label) +
                '</button>',
            )
            .join('')
        : '<div class="uc-sdrop-empty">No matches</div>';
      menu.hidden = false;
    };
    this.root.addEventListener('focusin', (ev) => {
      const inp = ev.target.closest?.('.uc-sdrop-input');
      if (!inp) return;
      renderSdrop(inp.closest('.uc-sdrop'), '');
    });
    this.root.addEventListener('input', (ev) => {
      const inp = ev.target.closest?.('.uc-sdrop-input');
      if (!inp) return;
      const wrap = inp.closest('.uc-sdrop');
      // Typing the exact name of an option picks it; anything else stays as typed
      // and the field's check reports it.
      const typed = inp.value.trim().toLowerCase();
      const hit = JSON.parse(wrap.dataset.options || '[]')
        .map(optionOf)
        .find((o) => o.label.toLowerCase() === typed || o.value.toLowerCase() === typed);
      wrap.dataset.value = hit ? hit.value : inp.value;
      renderSdrop(wrap, inp.value);
    });
    this.root.addEventListener('pointerdown', (ev) => {
      const opt = ev.target.closest?.('.uc-sdrop-menu [data-opt]');
      if (!opt) return;
      ev.preventDefault();
      const wrap = opt.closest('.uc-sdrop');
      const inp = wrap.querySelector('.uc-sdrop-input');
      const val = opt.dataset.opt;
      wrap.dataset.value = val;
      if (inp) inp.value = opt.textContent;
      wrap.querySelector('.uc-sdrop-menu').hidden = true;
      wrap.dispatchEvent(new Event('input', { bubbles: true }));
      wrap.dispatchEvent(new Event('change', { bubbles: true }));
    });
    this.root.addEventListener('focusout', (ev) => {
      const wrap = ev.target.closest?.('.uc-sdrop');
      if (!wrap) return;
      setTimeout(() => {
        const active = this.root.getRootNode()?.activeElement;
        if (!wrap.contains(active)) {
          const menu = wrap.querySelector('.uc-sdrop-menu');
          if (menu) menu.hidden = true;
        }
      }, 120);
    });
    this.destroy = () => {
      this.destroyed = true;
      this._previewEditor?.destroy();
      this._previewEditor = null;
      this.abortGen?.();
      this.recognition?.stop();
      if (this._previewBlobUrl) {
        URL.revokeObjectURL(this._previewBlobUrl);
        this._previewBlobUrl = null;
      }
      document.removeEventListener('pointerdown', closeMenu);
      observer.disconnect();
      this.clearRows();
      for (const dispose of this.plugins.values()) dispose();
      this.plugins.clear();
      this.rendererState.clear();
      this.root.replaceChildren();
    };
    q('main small').hidden = true;
    q('.note').textContent = this.footnote;
    this.root
      .querySelectorAll('[data-toggle]')
      .forEach(
        (b) => (b.onclick = () => q('.uc-shell').classList.toggle('closed')),
      );
    q('[data-new]').onclick = () => this.run(() => this.open(null));
    q('.search input').oninput = () => this.nav();
    q('dialog button').onclick = () => q('dialog').close();
    q('dialog form').onsubmit = (ev) => {
      ev.preventDefault();
      const input = q('dialog input');
      if (!input.value.trim()) return;
      this.run(async () => {
        const p = await this.api.createProject(input.value.trim());
        input.value = '';
        q('dialog').close();
        await this.open(null, p.id);
      });
    };
    q('.dock form').onsubmit = (ev) => {
      ev.preventDefault();
      this.run(() => this.send());
    };
    this.bindResizer(q('.sidebar-resizer'), q('aside'), {
      side: 'left',
      min: 200,
    });
    await this.account();
  }
  async run(fn) {
    if (this.busy || this.destroyed) return;
    this.busy = true;
    this.q('[role=alert]').textContent = '';
    this.q('.uc-shell').inert = true;
    try {
      await fn();
    } catch (err) {
      if (!this.destroyed) this.q('[role=alert]').textContent = err.message;
    } finally {
      this.busy = false;
      if (!this.destroyed) this.q('.uc-shell').inert = false;
    }
  }
  async account() {
    this.user = await this.api.getCurrentUser();
    const accounts = (await this.api.listAccounts?.()) ?? [this.user];
    if (this.destroyed) return;
    this.q('.account').innerHTML =
      '<b>' +
      e(this.user.name.slice(0, 1)) +
      '</b><select aria-label="Account" ' +
      (accounts.length === 1 ? 'disabled' : '') +
      '>' +
      accounts
        .map(
          (a) =>
            '<option value="' +
            e(a.id) +
            '" ' +
            (a.id === this.user.id ? 'selected' : '') +
            '>' +
            e(a.name) +
            '</option>',
        )
        .join('') +
      '</select>';
    this.q('.account select').onchange = (ev) =>
      this.run(async () => {
        await this.api.switchAccount(ev.target.value);
        await this.account();
      });
    await this.open(null);
  }
  async open(id, project = null) {
    if (this.destroyed) return;
    this.id = id;
    this.project = project;
    this.active = null;
    this.activePreview = null;
    this.files = [];
    this.text = '';
    this.q('.search input').value = '';
    if (this.q('.uc-shell').clientWidth < 760)
      this.q('.uc-shell').classList.add('closed');
    await this.refresh();
  }
  nav() {
    const nav = this.q('nav');
    const search = this.q('.search input').value.toLowerCase();
    const byPin = (a, b) => Number(Boolean(b.pinned)) - Number(Boolean(a.pinned));
    const canEditChat = typeof this.api.updateChat === 'function';
    const canDeleteChat = typeof this.api.deleteChat === 'function';
    const canEditProject = typeof this.api.updateProject === 'function';
    const canDeleteProject = typeof this.api.deleteProject === 'function';
    const list = (id) =>
      this.chats
        .filter(
          (c) =>
            (!this.features.projects || c.projectId == id) &&
            c.title.toLowerCase().includes(search),
        )
        .sort(byPin)
        .map(
          (c) =>
            '<div class="nav-row' +
            (c.id === this.id ? ' active' : '') +
            '"><button data-chat="' +
            e(c.id) +
            '" class="' +
            (c.id === this.id ? 'selected' : '') +
            '">' +
            (c.pinned ? '<span class="pin-dot" title="Pinned">' + icon('pin') + '</span>' : '') +
            '<span>' +
            e(c.title) +
            '</span></button>' +
            (canEditChat || canDeleteChat
              ? '<button type="button" class="nav-more" data-more-chat="' +
                e(c.id) +
                '" aria-label="Chat options">' +
                icon('more') +
                '</button>'
              : '') +
            '</div>',
        )
        .join('');
    nav.innerHTML =
      '<h4>Projects</h4><button data-project>' +
      icon('plus') +
      'New project</button>' +
      [...this.projects]
        .sort(byPin)
        .map(
          (p) =>
            '<details open><summary>' +
            icon('folder') +
            (p.pinned ? '<span class="pin-dot" title="Pinned">' + icon('pin') + '</span>' : '') +
            '<span>' +
            e(p.name) +
            '</span>' +
            (canEditProject || canDeleteProject
              ? '<button type="button" class="nav-more" data-more-project="' +
                e(p.id) +
                '" aria-label="Project options">' +
                icon('more') +
                '</button>'
              : '') +
            '</summary><button data-start="' +
            e(p.id) +
            '">+ New chat</button>' +
            list(p.id) +
            '</details>',
        )
        .join('') +
      '<h4>Your chats</h4>' +
      (list(null) ||
        '<small>' + (search ? 'No matches' : 'No chats yet') + '</small>');
    if (!this.features.projects) {
      nav.querySelector('h4').remove();
      nav.querySelector('[data-project]').remove();
    }
    nav.onclick = (ev) => {
      const b = ev.target.closest('button');
      if (!b) return;
      if (b.dataset.moreChat || b.dataset.moreProject) {
        ev.preventDefault();
        ev.stopPropagation();
        this.openNavMenu(b);
        return;
      }
      if (b.hasAttribute('data-project')) return this.q('dialog').showModal();
      this.run(() => this.open(b.dataset.chat ?? null, b.dataset.start));
    };
  }
  openNavMenu(anchor) {
    const menu = this.q('.nav-menu');
    const chatId = anchor.dataset.moreChat;
    const projectId = anchor.dataset.moreProject;
    const item = chatId
      ? this.chats.find((c) => c.id === chatId)
      : this.projects.find((p) => p.id === projectId);
    if (!item || !menu) return;
    const isChat = Boolean(chatId);
    const items = [];
    if (isChat ? this.api.updateChat : this.api.updateProject) {
      items.push(
        '<button type="button" data-act="pin">' +
          icon('pin') +
          (item.pinned ? 'Unpin' : 'Pin') +
          '</button>',
        '<button type="button" data-act="rename">' +
          icon('edit') +
          'Rename</button>',
      );
      if (isChat && this.features.projects)
        items.push(
          '<button type="button" data-act="move">' +
            icon('folder') +
            'Move to folder</button>',
        );
    }
    if (isChat ? this.api.deleteChat : this.api.deleteProject)
      items.push(
        '<button type="button" class="danger" data-act="delete">' +
          icon('trash') +
          'Delete</button>',
      );
    menu.innerHTML = items.join('');
    menu.hidden = false;
    const rect = anchor.getBoundingClientRect();
    const shellRect = this.q('.uc-shell').getBoundingClientRect();
    menu.style.top = Math.min(rect.bottom - shellRect.top + 4, shellRect.height - 160) + 'px';
    menu.style.left = Math.max(8, rect.left - shellRect.left) + 'px';
    menu.onclick = (ev) => {
      const btn = ev.target.closest('[data-act]');
      if (!btn) return;
      menu.hidden = true;
      const act = btn.dataset.act;
      if (act === 'pin')
        this.run(async () => {
          if (isChat) await this.api.updateChat(chatId, { pinned: !item.pinned });
          else await this.api.updateProject(projectId, { pinned: !item.pinned });
          await this.refresh();
        });
      else if (act === 'rename')
        this.openRenameModal(isChat ? 'chat' : 'project', item);
      else if (act === 'move') this.openMoveModal(item);
      else if (act === 'delete')
        this.run(async () => {
          if (isChat) {
            await this.api.deleteChat(chatId);
            if (this.id === chatId) return this.open(null);
          } else {
            await this.api.deleteProject(projectId);
            if (this.project === projectId) this.project = null;
          }
          await this.refresh();
        });
    };
  }
  openRenameModal(kind, item) {
    const modal = this.q('.uc-modal');
    const current = kind === 'chat' ? item.title : item.name;
    modal.innerHTML =
      '<form method="dialog"><h3>Rename ' +
      kind +
      '</h3><input required maxlength="70" value="' +
      e(current) +
      '" aria-label="New name"><footer><button type="button">Cancel</button><button class="solid">Save</button></footer></form>';
    modal.querySelector('button[type=button]').onclick = () => modal.close();
    modal.querySelector('form').onsubmit = (ev) => {
      ev.preventDefault();
      const val = modal.querySelector('input').value.trim();
      if (!val) return;
      modal.close();
      this.run(async () => {
        if (kind === 'chat') await this.api.updateChat(item.id, { title: val });
        else await this.api.updateProject(item.id, { name: val });
        await this.refresh();
      });
    };
    modal.showModal();
    const input = modal.querySelector('input');
    input.focus();
    input.select();
  }
  openMoveModal(chat) {
    const modal = this.q('.uc-modal');
    modal.innerHTML =
      '<form method="dialog"><h3>Move to folder</h3><div class="move-list">' +
      this.projects
        .map(
          (p) =>
            '<button type="button" data-folder="' +
            e(p.id) +
            '" class="' +
            (chat.projectId === p.id ? 'selected' : '') +
            '">' +
            icon('folder') +
            '<span>' +
            e(p.name) +
            '</span></button>',
        )
        .join('') +
      (chat.projectId
        ? '<button type="button" data-folder="">Remove from folder</button>'
        : '') +
      '</div><footer><button type="button">Cancel</button></footer></form>';
    modal.querySelector('footer button').onclick = () => modal.close();
    modal.querySelector('.move-list').onclick = (ev) => {
      const btn = ev.target.closest('[data-folder]');
      if (!btn) return;
      const targetProject = btn.dataset.folder || null;
      modal.close();
      this.run(async () => {
        await this.api.updateChat(chat.id, { projectId: targetProject });
        await this.refresh();
      });
    };
    modal.showModal();
  }
  async refresh() {
    if (this.destroyed) return;
    this.projects = this.features.projects ? await this.api.listProjects() : [];
    this.chats = this.features.chatHistory ? await this.api.listChats() : [];
    if (this.destroyed) return;
    const chat = this.chats.find((c) => c.id === this.id);
    this.project = chat?.projectId ?? this.project;
    const project = this.projects.find((p) => p.id === this.project);
    this.q('main strong').textContent = [
      project?.name,
      chat?.title ?? this.name,
    ]
      .filter(Boolean)
      .join(' / ');
    this.nav();
    const messages = this.id ? await this.api.getMessages(this.id) : [];
    if (this.destroyed) return;
    const box = this.q('article');
    const minimap = this.q('.chat-minimap');
    const scrollBtn = this.q('.scroll-bottom');
    this.q('main').classList.toggle('welcome', !messages.length);
    for (const draft of this.drafts.values()) draft.row = null;
    this.clearRows();
    box.innerHTML = '';
    this.active = null;
    if (!messages.length) {
      const h = document.createElement('h1');
      h.textContent = this.welcome;
      box.append(h);
      for (const s of this.suggestions) {
        const text = typeof s === 'string' ? s : s.prompt;
        const b = document.createElement('button');
        b.textContent = typeof s === 'string' ? s : s.label ?? s.prompt;
        b.onclick = () => this.run(() => this.send(text));
        box.append(b);
      }
    }
    // Keep the latest reply visible as lazy renderers acquire their final height.
    let follow = true;
    let previous = 0;
    const updateMinimap = () => {
      if (!minimap) return;
      const rows = [...box.children].filter(
        (el) =>
          el.dataset.blockId ||
          el.classList.contains('user') ||
          el.classList.contains('answer'),
      );
      const scrollable =
        box.scrollHeight > box.clientHeight + 40 && rows.length > 1;
      minimap.hidden = !scrollable;
      if (!scrollable) {
        minimap.innerHTML = '';
        return;
      }
      const userRows = rows.filter((r) => r.classList.contains('user'));
      const targets = userRows.length > 1 ? userRows : rows;
      const mid = box.scrollTop + box.clientHeight / 2;
      let activeIdx = 0;
      let bestDist = Infinity;
      targets.forEach((r, i) => {
        const d = Math.abs(r.offsetTop + r.offsetHeight / 2 - mid);
        if (d < bestDist) {
          bestDist = d;
          activeIdx = i;
        }
      });
      minimap.innerHTML =
        '<div class="mm-rail">' +
        targets
          .map((r, i) => {
            const label =
              r.dataset.label ||
              (r.classList.contains('user') ? 'Message' : 'Reply');
            return (
              '<button type="button" class="mm-tick' +
              (i === activeIdx ? ' is-active' : '') +
              '" data-mm="' +
              i +
              '" aria-label="Jump to ' +
              e(label) +
              '"></button>'
            );
          })
          .join('') +
        '</div><div class="mm-popover">' +
        targets
          .map((r, i) => {
            const label =
              r.dataset.label ||
              (r.classList.contains('user') ? 'Message' : 'Reply');
            return (
              '<button type="button" class="mm-item' +
              (i === activeIdx ? ' is-active' : '') +
              '" data-mm="' +
              i +
              '">' +
              e(label) +
              '</button>'
            );
          })
          .join('') +
        '</div>';
    };
    if (minimap) {
      minimap.onclick = (ev) => {
        const tick = ev.target.closest('[data-mm]');
        if (!tick) return;
        const rows = [...box.children].filter(
          (el) =>
            el.dataset.blockId ||
            el.classList.contains('user') ||
            el.classList.contains('answer'),
        );
        const userRows = rows.filter((r) => r.classList.contains('user'));
        const targets = userRows.length > 1 ? userRows : rows;
        const target = targets[Number(tick.dataset.mm)];
        if (!target) return;
        target.scrollIntoView({ behavior: 'smooth', block: 'center' });
        target.classList.add('uc-highlight');
        setTimeout(() => target.classList.remove('uc-highlight'), 1500);
      };
    }
    const updateScrollBtn = () => {
      if (!scrollBtn) return;
      scrollBtn.hidden =
        box.scrollHeight - box.clientHeight - box.scrollTop < 80;
    };
    if (scrollBtn) {
      scrollBtn.onclick = () =>
        box.scrollTo({ top: box.scrollHeight, behavior: 'smooth' });
    }
    const onScroll = () => {
      if (box.scrollTop < previous) follow = false;
      if (box.scrollHeight - box.clientHeight - box.scrollTop < 16)
        follow = true;
      previous = box.scrollTop;
      if (box.scrollTop < 60 && renderedStart > 0) loadOlder();
      updateMinimap();
      updateScrollBtn();
    };
    box.addEventListener('scroll', onScroll);
    const layout = new ResizeObserver(() => {
      if (follow) box.scrollTop = box.scrollHeight;
      updateMinimap();
      updateScrollBtn();
    });
    this.cleanups.push(() => {
      layout.disconnect();
      box.removeEventListener('scroll', onScroll);
    });
    const PAGE_SIZE = 20;
    let renderedStart = Math.max(0, messages.length - PAGE_SIZE);
    let loadBanner = null;
    const renderMsg = (mi, targetParent) => {
      const m = messages[mi];
      for (const b of m.blocks) {
        // A heading above a reply part only when the server asks for one.
        if (m.role === 'assistant' && b.metadata?.label) {
          const point = document.createElement('div');
          point.className = 'block-point';
          const pointLabel = b.metadata.label;
          point.innerHTML =
            '<span class="bp-dot" aria-hidden="true"></span><strong>' +
            e(pointLabel) +
            '</strong>';
          targetParent.append(point);
        }
        const row = document.createElement('div');
        row.className = m.role === 'user' ? 'user' : 'answer';
        if (b.id) row.dataset.blockId = b.id;
        row.dataset.label =
          b.metadata?.filename ||
          b.payload?.data?.title ||
          (typeof b.payload?.data === 'string'
            ? b.payload.data.replace(/\s+/g, ' ').slice(0, 40)
            : b.type || 'Block');
        if (b.type === 'form' || b.metadata?.filename)
          row.dataset.kind = 'special';
        targetParent.append(row);
        layout.observe(row);
        // Preserve explicit block types. Only untyped inline strings need detection.
        const block =
          (!b.type || b.type === 'unknown') &&
          typeof b.payload?.data === 'string'
            ? { ...b, ...this.detectors.detect(b.payload.data) }
            : b;
        // Older registries may only contain display renderers and drop context.
        if (block.type === 'form' && !this.renderers.has?.('form')) {
          this.mountForm(row, block, m);
          continue;
        }
        const renderBlock =
          block.metadata?.filename && !block.payload?.uri
            ? { ...block, type: 'file' }
            : block;
        const stateKey = JSON.stringify([this.user.id, this.id, m.id, b.id]);
        if (!this.rendererState.has(stateKey))
          this.rendererState.set(stateKey, {});
        const output = this.renderers.render(renderBlock, {
          state: this.rendererState.get(stateKey),
          form: () => this.mountForm(row, b, m),
          onDispose: (fn) => this.cleanups.push(fn),
          openArtifact: (artifactBlock) => this.openFilePreview(artifactBlock),
          openSource: (preview) => this.openSourcePreview(preview),
          action: (actionId, values) =>
            this.run(async () => {
              await this.api.performAction(this.id, {
                blockId: b.id,
                actionId,
                values,
              });
              this.rendererState.delete(stateKey);
              await this.refresh();
            }),
        });
        if (output instanceof Node) row.append(output);
        else if (output != null) row.innerHTML = output;
        for (const pre of row.querySelectorAll('pre.uc-code')) {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'code-copy';
          btn.textContent = 'Copy';
          btn.onclick = async () => {
            const code = pre.querySelector('code')?.textContent ?? pre.textContent;
            await this.copyText(code);
            btn.textContent = 'Copied';
            setTimeout(() => (btn.textContent = 'Copy'), 1200);
          };
          pre.append(btn);
        }
        const fileCard = row.querySelector('.uc-file, .uc-doc');
        if (fileCard && b.metadata?.filename) {
          const cachedFile = this.fileCache.get(b.id);
          const isImg =
            cachedFile &&
            ((b.mimeType || '').startsWith('image/') ||
              /\.(png|jpe?g|gif|webp|svg|bmp|ico|avif)$/i.test(
                b.metadata.filename,
              ));
          if (isImg) {
            const thumbUrl = URL.createObjectURL(cachedFile);
            this.cleanups.push(() => URL.revokeObjectURL(thumbUrl));
            const img = document.createElement('img');
            img.className = 'uc-thumb';
            img.src = thumbUrl;
            img.alt = b.metadata.filename;
            fileCard.replaceChildren(img);
            fileCard.classList.add('is-image');
            row.classList.add('user-image');
          }
          fileCard.classList.add('is-clickable');
          fileCard.setAttribute('role', 'button');
          fileCard.setAttribute('tabindex', '0');
          fileCard.title = 'Click to preview ' + b.metadata.filename;
          fileCard.onclick = () => this.openFilePreview(b);
          fileCard.onkeydown = (ev) => {
            if (ev.key === 'Enter' || ev.key === ' ') {
              ev.preventDefault();
              this.openFilePreview(b);
            }
          };
        }
      }
      if (m.role === 'user') {
        const textVal = m.blocks
          .filter((b) => typeof b.payload?.data === 'string' && !b.metadata?.filename)
          .map((b) => b.payload.data)
          .join('\n');
        if (textVal && typeof this.api.truncateMessages === 'function') {
          const bar = document.createElement('div');
          bar.className = 'user-actions';
          bar.innerHTML =
            '<button type="button" class="msg-act" data-edit title="Edit message" aria-label="Edit message">' +
            icon('edit') +
            '</button>';
          bar.querySelector('[data-edit]').onclick = () => {
            const bubble = bar.previousElementSibling;
            if (!bubble) return;
            bubble.innerHTML =
              '<div class="edit-prompt"><textarea rows="2">' +
              e(textVal) +
              '</textarea><div class="edit-prompt-btns"><button type="button" class="ep-cancel">Cancel</button><button type="button" class="solid ep-save">Send</button></div></div>';
            const ta = bubble.querySelector('textarea');
            ta.focus();
            bubble.querySelector('.ep-cancel').onclick = () => this.refresh();
            bubble.querySelector('.ep-save').onclick = () => {
              const next = ta.value.trim();
              if (!next) return;
              this.run(async () => {
                await this.api.truncateMessages(this.id, mi);
                await this.send(next);
              });
            };
          };
          targetParent.append(bar);
        }
      } else {
        const bar = document.createElement('div');
        bar.className = 'msg-actions';
        const canRegen =
          typeof this.api.truncateMessages === 'function' &&
          mi > 0 &&
          messages[mi - 1]?.role === 'user';
        bar.innerHTML =
          '<button type="button" class="msg-act" data-copy title="Copy" aria-label="Copy reply">' +
          icon('copy') +
          '</button>' +
          (canRegen
            ? '<button type="button" class="msg-act" data-regen title="Regenerate" aria-label="Regenerate reply">' +
              icon('refresh') +
              '</button>'
            : '');
        bar.querySelector('[data-copy]').onclick = async (ev) => {
          const btn = ev.currentTarget;
          const plain = m.blocks
            .map((b) =>
              typeof b.payload?.data === 'string'
                ? b.payload.data
                : JSON.stringify(b.payload?.data ?? '', null, 2),
            )
            .join('\n\n');
          await this.copyText(plain);
          btn.innerHTML = icon('check');
          btn.classList.add('is-active');
          setTimeout(() => {
            btn.innerHTML = icon('copy');
            btn.classList.remove('is-active');
          }, 1200);
        };
        const regenBtn = bar.querySelector('[data-regen]');
        if (regenBtn) {
          regenBtn.onclick = () => {
            const prev = messages[mi - 1];
            const prevText = prev.blocks
              .map((b) => b.payload?.data ?? '')
              .join(' ')
              .trim();
            this.run(async () => {
              await this.api.truncateMessages(this.id, mi - 1);
              await this.send(prevText);
            });
          };
        }
        targetParent.append(bar);
      }
    };
    const uploadedFiles = [];
    for (const m of messages)
      for (const b of m.blocks)
        if (b.metadata?.filename)
          uploadedFiles.push({
            blockId: b.id,
            name: b.metadata.filename,
            size: b.metadata.sizeBytes,
            block: b,
          });
    const loadOlder = (count = PAGE_SIZE) => {
      if (renderedStart <= 0) return;
      const nextStart = Math.max(0, renderedStart - count);
      const prevHeight = box.scrollHeight;
      const prevTop = box.scrollTop;
      const frag = document.createDocumentFragment();
      for (let i = nextStart; i < renderedStart; i++) renderMsg(i, frag);
      renderedStart = nextStart;
      if (loadBanner) {
        loadBanner.after(frag);
        if (renderedStart === 0) {
          loadBanner.remove();
          loadBanner = null;
        } else {
          loadBanner.querySelector('button').textContent =
            'Load earlier messages (' + renderedStart + ' older)';
        }
      } else {
        box.prepend(frag);
      }
      box.scrollTop = prevTop + (box.scrollHeight - prevHeight);
      updateMinimap();
    };
    this._ensureRendered = () => {
      if (renderedStart > 0) loadOlder(renderedStart);
    };
    if (renderedStart > 0) {
      loadBanner = document.createElement('div');
      loadBanner.className = 'load-older';
      loadBanner.innerHTML =
        '<button type="button">Load earlier messages (' +
        renderedStart +
        ' older)</button>';
      loadBanner.querySelector('button').onclick = () => loadOlder();
      box.append(loadBanner);
    }
    for (let mi = renderedStart; mi < messages.length; mi++) renderMsg(mi, box);
    this._lastFiles = uploadedFiles;
    this.renderFilesPanel(uploadedFiles);
    this.compose();
    box.scrollTop = box.scrollHeight;
    updateMinimap();
    updateScrollBtn();
  }
  renderFilesPanel(files) {
    const panel = this.q('.files-panel');
    if (!panel) return;
    if (this.activeSource) {
      this.renderSourcePane(panel, files);
      return;
    }
    if (this.activePreview) {
      this.renderPreviewPane(panel, this.activePreview, files);
      return;
    }
    panel.classList.remove('has-preview');
    panel.hidden = !files.length;
    if (!files.length) {
      panel.innerHTML = '';
      return;
    }
    panel.classList.toggle('expanded', this.filesExpanded);
    panel.style.width = this.filesExpanded
      ? ''
      : this.filesPanelWidth + 'px';
    panel.innerHTML =
      '<div class="files-resizer" role="separator" aria-orientation="vertical" aria-label="Resize files panel"></div>' +
      '<div class="files-header"><h4>Uploaded files (' +
      files.length +
      ')</h4><button type="button" class="files-expand" aria-label="' +
      (this.filesExpanded ? 'Collapse files panel' : 'Expand files panel') +
      '" title="' +
      (this.filesExpanded ? 'Collapse' : 'Expand') +
      '">' +
      icon(this.filesExpanded ? 'collapse' : 'expand') +
      '</button></div><div class="files-list">' +
      files
        .map((f) => {
          const ext = (f.name.includes('.') ? f.name.split('.').pop() : 'FILE')
            .slice(0, 6)
            .toUpperCase();
          return (
            '<div class="files-item"><button type="button" data-jump="' +
            e(f.blockId) +
            '" title="' +
            e(f.name) +
            '">' +
            '<span class="uc-file-badge">' +
            e(ext) +
            '</span><span class="files-item-text"><strong>' +
            e(f.name) +
            '</strong>' +
            (f.size != null ? '<small>' + e(formatSize(f.size)) + '</small>' : '') +
            '</span></button><button type="button" class="files-preview-btn" data-preview="' +
            e(f.blockId) +
            '" aria-label="Preview ' +
            e(f.name) +
            '" title="Preview">' +
            icon('eye') +
            '</button></div>'
          );
        })
        .join('') +
      '</div>';
    const expandBtn = panel.querySelector('.files-expand');
    expandBtn.onclick = () => {
      this.filesExpanded = !this.filesExpanded;
      panel.classList.toggle('expanded', this.filesExpanded);
      panel.style.width = this.filesExpanded
        ? ''
        : this.filesPanelWidth + 'px';
      expandBtn.innerHTML = icon(this.filesExpanded ? 'collapse' : 'expand');
      expandBtn.setAttribute(
        'aria-label',
        this.filesExpanded ? 'Collapse files panel' : 'Expand files panel',
      );
      expandBtn.title = this.filesExpanded ? 'Collapse' : 'Expand';
    };
    this.bindResizer(panel.querySelector('.files-resizer'), panel, {
      side: 'right',
      min: 220,
      onStart: () => {
        this.filesExpanded = false;
        panel.classList.remove('expanded');
        expandBtn.innerHTML = icon('expand');
      },
      onResize: (w) => {
        this.filesPanelWidth = w;
      },
    });
    panel.querySelector('.files-list').onclick = (ev) => {
      const prevBtn = ev.target.closest('[data-preview]');
      if (prevBtn) {
        const match = files.find((f) => f.blockId === prevBtn.dataset.preview);
        if (match) this.openFilePreview(match.block);
        return;
      }
      const btn = ev.target.closest('[data-jump]');
      if (!btn) return;
      let target = this.q(
        'article [data-block-id="' + CSS.escape(btn.dataset.jump) + '"]',
      );
      if (!target && this._ensureRendered) {
        this._ensureRendered();
        target = this.q(
          'article [data-block-id="' + CSS.escape(btn.dataset.jump) + '"]',
        );
      }
      if (!target) return;
      target.scrollIntoView({ behavior: 'smooth', block: 'center' });
      target.classList.add('uc-highlight');
      setTimeout(() => target.classList.remove('uc-highlight'), 1500);
    };
  }
  // A source of an answer, shown in the side pane: the page picture with the passage highlighted when there is one,
  // and the passage's own words. preview = { title, subtitle, text, image (address), highlight: [left, top, right, bottom] 0-1 }.
  async openSourcePreview(preview) {
    if (!preview) return;
    this.activePreview = null;
    this.activeSource = preview;
    const panel = this.q('.files-panel');
    if (panel) await this.renderSourcePane(panel, this._lastFiles ?? []);
  }
  async renderSourcePane(panel, files = []) {
    const p = this.activeSource;
    this._lastFiles = files;
    panel.hidden = false;
    panel.classList.add('has-preview');
    panel.classList.toggle('expanded', this.filesExpanded);
    panel.style.width = this.filesExpanded ? '' : this.previewPanelWidth + 'px';
    const box = Array.isArray(p.highlight) && p.highlight.length === 4 ? p.highlight.map(Number) : null;
    const pct = (v) => Math.max(0, Math.min(100, v * 100)).toFixed(2) + '%';
    panel.innerHTML =
      '<div class="files-resizer" role="separator" aria-orientation="vertical" aria-label="Resize preview panel"></div>' +
      '<div class="artifact-card"><div class="preview-pane-header"><div class="uc-file-info"><strong>' + e(p.title || 'Source') + '</strong>' +
      (p.subtitle ? '<small>' + e(p.subtitle) + '</small>' : '') +
      '</div><button type="button" class="preview-close" aria-label="Close" title="Close">×</button></div>' +
      '<div class="preview-pane-body uc-source-body">' +
      (p.image
        ? '<div class="uc-page"><div class="uc-page-loading">Loading the page…</div><img alt="' + e(p.subtitle || 'Page') + '" hidden>' +
          (box ? '<div class="uc-page-mark" style="left:' + pct(box[0] - 0.01) + ';top:' + pct(box[1] - 0.006) + ';width:' +
            pct(box[2] - box[0] + 0.02) + ';height:' + pct(box[3] - box[1] + 0.012) + '"></div>' : '') + '</div>'
        : '') +
      (p.text ? '<blockquote class="uc-passage">' + e(p.text) + '</blockquote>' : '') +
      '</div></div>';
    this.bindResizer(panel.querySelector('.files-resizer'), panel, {
      side: 'right', min: 300,
      onStart: () => { this.filesExpanded = false; panel.classList.remove('expanded'); },
      onResize: (w) => { this.previewPanelWidth = w; },
    });
    panel.querySelector('.preview-close').onclick = () => {
      this.activeSource = null;
      this.renderFilesPanel(files);
    };
    const img = panel.querySelector('.uc-page img');
    if (img) {
      try {
        const src = await this.loadAsset(p.image);
        if (this.activeSource !== p || !img.isConnected) return;
        img.onload = () => {
          panel.querySelector('.uc-page-loading')?.remove();
          img.hidden = false;
          panel.querySelector('.uc-page-mark')?.scrollIntoView({ block: 'center' });
        };
        img.src = src;
      } catch {
        panel.querySelector('.uc-page')?.remove();  // the passage's words are still shown
      }
    }
  }
  // An address from the server (relative to the chat endpoint, maybe needing the same key) as something <img> can show.
  async loadAsset(uri) {
    if (typeof this.api.fetchAsset === 'function') {
      const url = await this.api.fetchAsset(uri);
      if (url?.startsWith('blob:')) this.cleanups.push(() => URL.revokeObjectURL(url));
      return url;
    }
    const url = safeUrl(uri, { allowData: true });
    if (!url) throw Error('Not a safe address');
    return url;
  }
  async openFilePreview(block) {
    this.activeSource = null;
    this.activePreview = block;
    const panel = this.q('.files-panel');
    if (!panel) return;
    await this.renderPreviewPane(panel, block, this._lastFiles ?? []);
  }
  async renderPreviewPane(panel, block, files = []) {
    this._lastFiles = files;
    panel.hidden = false;
    panel.classList.add('has-preview');
    panel.classList.toggle('expanded', this.filesExpanded);
    panel.style.width = this.filesExpanded
      ? ''
      : this.previewPanelWidth + 'px';

    const name = block.metadata?.filename || block.payload?.data || 'File';
    const ext = (name.includes('.') ? name.split('.').pop() : 'FILE')
      .slice(0, 6)
      .toUpperCase();
    const size = formatSize(block.metadata?.sizeBytes);
    const mime = (block.mimeType || '').toLowerCase();
    const cached = this.fileCache.get(block.id);
    // Server-supplied addresses are only used if they are web or in-page addresses.
    const uri = safeUrl(block.payload?.uri);
    const inlineText =
      !cached &&
      typeof block.payload?.data === 'string' &&
      block.payload.data !== name
        ? block.payload.data
        : null;
    if (this._previewBlobUrl) {
      URL.revokeObjectURL(this._previewBlobUrl);
      this._previewBlobUrl = null;
    }
    const blobSource =
      cached ??
      (inlineText !== null
        ? new File([inlineText], name, { type: mime || 'text/plain' })
        : null);
    const blobUrl = blobSource ? URL.createObjectURL(blobSource) : null;
    this._previewBlobUrl = blobUrl;
    const href = blobUrl || uri || '';
    const isText =
      mime.startsWith('text/') ||
      /json|xml|javascript|ecmascript|csv/.test(mime) ||
      /\.(txt|md|markdown|json|csv|tsv|js|mjs|cjs|ts|tsx|jsx|py|java|c|cpp|h|cs|go|rs|rb|php|sh|bat|ps1|html|htm|css|scss|xml|yaml|yml|toml|ini|env|log|sql)$/i.test(
        name,
      );

    const isCsv = /\.(csv|tsv)$/i.test(name);
    const isMd = /\.(md|markdown)$/i.test(name);
    const isSvg = /\.svg$/i.test(name);
    const isCode =
      block.type === 'code-editor' ||
      /\.(js|mjs|cjs|ts|tsx|jsx|py|json|sql)$/i.test(name);
    const hasVisualToggle = isCsv || isMd || isSvg;
    const renderMdPreview = (src) =>
      src
        .split(/\r?\n\r?\n/)
        .map((blk) => {
          if (/^###\s+/.test(blk)) return '<h3>' + e(blk.replace(/^###\s+/, '')) + '</h3>';
          if (/^##\s+/.test(blk)) return '<h2>' + e(blk.replace(/^##\s+/, '')) + '</h2>';
          if (/^#\s+/.test(blk)) return '<h1>' + e(blk.replace(/^#\s+/, '')) + '</h1>';
          return '<p>' + e(blk).replace(/\n/g, '<br>') + '</p>';
        })
        .join('');
    const csvTableHtml = (csvText) => {
      const sep = /\.tsv$/i.test(name) ? '\t' : ',';
      const rows = csvText
        .trim()
        .split(/\r?\n/)
        .slice(0, 200)
        .map((line) => {
          if (sep === '\t') return line.split('\t');
          const cols = [];
          let cur = '',
            inQ = false;
          for (let i = 0; i < line.length; i++) {
            const ch = line[i];
            if (ch === '"' && line[i + 1] === '"') {
              cur += '"';
              i++;
            } else if (ch === '"') inQ = !inQ;
            else if (ch === ',' && !inQ) {
              cols.push(cur);
              cur = '';
            } else cur += ch;
          }
          cols.push(cur);
          return cols;
        });
      return rows.length
        ? '<div class="preview-sheet"><table><tbody>' +
            rows
              .map(
                (r) =>
                  '<tr>' +
                  r
                    .map(
                      (c) =>
                        '<td contenteditable="true" spellcheck="false">' +
                        e(c) +
                        '</td>',
                    )
                    .join('') +
                  '</tr>',
              )
              .join('') +
            '</tbody></table></div>'
        : '<div class="preview-empty"><p>This CSV file is empty.</p></div>';
    };
    const tableToCsv = () => {
      const sep = /\.tsv$/i.test(name) ? '\t' : ',';
      const table = panel.querySelector('.preview-table-view table');
      if (!table) return '';
      return [...table.querySelectorAll('tr')]
        .map((tr) =>
          [...tr.querySelectorAll('td')]
            .map((td) => {
              const v = td.textContent ?? '';
              return sep === ',' && /[",\n\r]/.test(v)
                ? '"' + v.replace(/"/g, '""') + '"'
                : v;
            })
            .join(sep),
        )
        .join('\n');
    };

    let bodyHtml = '';
    let editableText = null;
    if ((cached || inlineText !== null) && isText) {
      const raw = cached ? await cached.text() : inlineText;
      editableText =
        raw.length > 200000 ? raw.slice(0, 200000) : raw;
      const visualHtml = isCsv
        ? '<div class="preview-table-view">' + csvTableHtml(editableText) + '</div>'
        : isMd
          ? '<div class="preview-table-view preview-doc">' + renderMdPreview(editableText) + '</div>'
          : isSvg
            ? '<div class="preview-table-view"><img class="preview-media" src="data:image/svg+xml;utf8,' +
              encodeURIComponent(editableText) +
              '" alt="' +
              e(name) +
              '"></div>'
            : '';
      bodyHtml =
        visualHtml +
        (isCode ? '<div class="preview-cm"></div>' : '') +
        '<textarea class="preview-editor"' +
        (hasVisualToggle || isCode ? ' hidden' : '') +
        ' spellcheck="false" aria-label="Edit ' +
        e(name) +
        '">' +
        e(editableText) +
        '</textarea>';
    } else if (cached && cached.size === 0) {
      bodyHtml =
        '<div class="preview-empty"><p>This file is empty (0 B).</p></div>';
    } else if (
      href &&
      (mime.startsWith('image/') ||
        /\.(png|jpe?g|gif|webp|svg|bmp|ico|avif)$/i.test(name))
    ) {
      bodyHtml =
        '<img class="preview-media" src="' + e(href) + '" alt="' + e(name) + '">';
    } else if (href && (mime === 'application/pdf' || /\.pdf$/i.test(name))) {
      bodyHtml =
        '<iframe class="preview-frame" src="' +
        e(href) +
        '" title="' +
        e(name) +
        '"></iframe>';
    } else if (
      href &&
      (mime.startsWith('video/') || /\.(mp4|webm|mov|m4v|ogv)$/i.test(name))
    ) {
      bodyHtml =
        '<video class="preview-media" controls src="' + e(href) + '"></video>';
    } else if (
      href &&
      (mime.startsWith('audio/') ||
        /\.(mp3|wav|ogg|m4a|flac|aac)$/i.test(name))
    ) {
      bodyHtml = '<audio controls src="' + e(href) + '"></audio>';
    } else if (cached && (ext === 'DOCX' || ext === 'XLSX' || ext === 'PPTX')) {
      try {
        bodyHtml = (await previewOfficeFile(cached, ext)) || '';
      } catch {
        bodyHtml = '';
      }
      if (!bodyHtml)
        bodyHtml =
          '<div class="preview-empty"><p>Could not parse this .' +
          e(ext.toLowerCase()) +
          ' file. Click Download to open it in your app.</p></div>';
    } else {
      bodyHtml =
        '<div class="preview-empty"><p>Browser preview is not available for <strong>.' +
        e(ext.toLowerCase()) +
        '</strong> files.</p>' +
        (mime ? '<small>' + e(mime) + '</small>' : '') +
        '</div>';
    }

    panel.innerHTML =
      '<div class="files-resizer" role="separator" aria-orientation="vertical" aria-label="Resize preview panel"></div>' +
      '<div class="artifact-card">' +
      '<div class="preview-pane-header">' +
      (files.length
        ? '<button type="button" class="preview-back" title="Back to files">←</button>'
        : '') +
      '<span class="uc-file-badge">' +
      e(ext) +
      '</span><div class="uc-file-info"><strong>' +
      e(name) +
      '</strong>' +
      (size ? '<small>' + e(size) + '</small>' : '') +
      '</div>' +
      (hasVisualToggle && editableText !== null
        ? '<div class="artifact-tabs" role="tablist"><button type="button" class="is-active" data-tab="preview">Preview</button><button type="button" data-tab="code">Code</button></div>'
        : '') +
      '<button type="button" class="preview-close" aria-label="Close preview" title="Close">×</button></div>' +
      '<div class="preview-pane-body">' +
      bodyHtml +
      '</div>' +
      '<div class="preview-pane-footer">' +
      (isCsv && editableText !== null
        ? '<button type="button" class="preview-add-row">+ Row</button>'
        : '') +
      (editableText !== null
        ? '<button type="button" class="preview-copy">Copy</button><button type="button" class="solid preview-save" hidden>Save changes</button>'
        : '') +
      (href
        ? '<a class="preview-download" href="' +
          e(href) +
          '" download="' +
          e(name) +
          '">Download</a>'
        : '') +
      '</div></div>';

    this._previewEditor?.destroy();
    this._previewEditor = null;
    this.bindResizer(panel.querySelector('.files-resizer'), panel, {
      side: 'right',
      min: 300,
      onStart: () => {
        this.filesExpanded = false;
        panel.classList.remove('expanded');
      },
      onResize: (w) => {
        this.previewPanelWidth = w;
      },
    });
    const closePreview = () => {
      this._previewEditor?.destroy();
      this._previewEditor = null;
      this.activePreview = null;
      this.renderFilesPanel(files);
    };
    if (panel.querySelector('.preview-back'))
      panel.querySelector('.preview-back').onclick = closePreview;
    panel.querySelector('.preview-close').onclick = closePreview;

    const editor = panel.querySelector('.preview-editor');
    const tableView = panel.querySelector('.preview-table-view');
    const tabs = panel.querySelector('.artifact-tabs');
    const addRowBtn = panel.querySelector('.preview-add-row');
    const saveBtn = panel.querySelector('.preview-save');
    const copyBtn = panel.querySelector('.preview-copy');
    const markDirty = () => {
      if (!saveBtn) return;
      saveBtn.hidden = false;
      saveBtn.disabled = false;
      saveBtn.textContent = 'Save changes';
    };
    if (tableView && isCsv) {
      tableView.oninput = () => {
        if (editor) editor.value = tableToCsv();
        markDirty();
      };
    }
    if (addRowBtn && tableView) {
      addRowBtn.onclick = () => {
        const tbody = tableView.querySelector('tbody');
        if (!tbody) return;
        const cols = tbody.querySelector('tr')?.children.length || 1;
        const tr = document.createElement('tr');
        for (let i = 0; i < cols; i++) {
          const td = document.createElement('td');
          td.contentEditable = 'true';
          td.spellcheck = false;
          tr.append(td);
        }
        tbody.append(tr);
        tr.firstElementChild?.focus();
        if (editor) editor.value = tableToCsv();
        markDirty();
      };
    }
    if (tabs && editor && tableView) {
      tabs.onclick = (ev) => {
        const btn = ev.target.closest('[data-tab]');
        if (!btn) return;
        const showCode = btn.dataset.tab === 'code';
        tabs
          .querySelectorAll('button')
          .forEach((b) => b.classList.toggle('is-active', b === btn));
        if (showCode && isCsv) editor.value = tableToCsv();
        else if (!showCode) {
          if (isCsv) tableView.innerHTML = csvTableHtml(editor.value);
          else if (isMd) tableView.innerHTML = renderMdPreview(editor.value);
          else if (isSvg)
            tableView.innerHTML =
              '<img class="preview-media" src="data:image/svg+xml;utf8,' +
              encodeURIComponent(editor.value) +
              '" alt="' +
              e(name) +
              '">';
        }
        editor.hidden = !showCode;
        tableView.hidden = showCode;
        if (addRowBtn) addRowBtn.hidden = showCode;
      };
    }
    const cmHost = panel.querySelector('.preview-cm');
    if (cmHost && editor && !this.loadEditor) {
      cmHost.hidden = true;
      editor.hidden = false;
    }
    if (cmHost && editor && this.loadEditor) {
      Promise.resolve(this.loadEditor())
        .then((lib) => {
          if (this.activePreview !== block || !cmHost.isConnected) return;
          const langExt = name.split('.').pop()?.toLowerCase();
          const grammar = new Map([
            ['js', lib.javascript],
            ['mjs', lib.javascript],
            ['cjs', lib.javascript],
            ['ts', lib.javascript],
            ['py', lib.python],
            ['json', lib.json],
            ['sql', lib.sql],
          ]).get(langExt);
          this._previewEditor = new lib.EditorView({
            parent: cmHost,
            root: panel.getRootNode(),
            doc: editor.value,
            extensions: [
              lib.basicSetup,
              ...(grammar ? [grammar()] : []),
              lib.EditorView.updateListener.of((u) => {
                if (u.docChanged) {
                  editor.value = u.state.doc.toString();
                  markDirty();
                }
              }),
            ],
          });
        })
        .catch(() => {
          cmHost.hidden = true;
          editor.hidden = false;
        });
    }
    if (editor && saveBtn) {
      editor.oninput = () => markDirty();
      saveBtn.onclick = async () => {
        const updated = new File([editor.value], name, {
          type: cached?.type || mime || 'text/plain',
        });
        this.fileCache.set(block.id, updated);
        if (inlineText !== null && block.payload)
          block.payload.data = editor.value;
        if (block.metadata) block.metadata.sizeBytes = updated.size;
        if (block.type === 'code-editor' && block.id && this.id) {
          await this.run(() =>
            this.api.performAction(this.id, {
              blockId: block.id,
              actionId: 'save-code',
              values: { code: editor.value },
            }),
          );
          return;
        }
        const sizeEl = panel.querySelector('.preview-pane-header small');
        if (sizeEl) sizeEl.textContent = formatSize(updated.size);
        const dl = panel.querySelector('.preview-download');
        if (dl) {
          if (this._previewBlobUrl) URL.revokeObjectURL(this._previewBlobUrl);
          this._previewBlobUrl = URL.createObjectURL(updated);
          dl.href = this._previewBlobUrl;
        }
        saveBtn.hidden = true;
      };
    }
    if (editor && copyBtn) {
      copyBtn.onclick = async () => {
        await navigator.clipboard?.writeText(editor.value);
        copyBtn.textContent = 'Copied';
        setTimeout(() => (copyBtn.textContent = 'Copy'), 1200);
      };
    }
  }
  mountForm(row, b, m) {
    if (
      m.role !== 'assistant' ||
      !Array.isArray(b.actions) ||
      !Array.isArray(b.payload?.data?.fields) ||
      !b.payload.data.fields.every((f) => this.controls.has(f?.type))
    ) {
      row.textContent =
        'This form cannot be shown: ' + (b.payload?.data?.title ?? 'unknown fields');
      return;
    }
    const key = JSON.stringify([this.user.id, this.id, b.id]);
    const d =
      this.drafts.get(key) ??
      new Draft(
        b,
        m.interaction?.targetBlockId === b.id ? m.interaction : null,
        this.controls,
      );
    this.drafts.set(key, d);
    d.status = b.status ?? d.status;
    if (
      d.status === 'draft' &&
      (!this.active || m.interaction?.targetBlockId === b.id || !m.interaction)
    ) {
      d.target = d.fields.length === 1 ? d.fields[0] : (d.target ?? d.next());
      this.active = d;
    }
    this.bindCard(row, d);
  }
  bindCard(row, d) {
    row.innerHTML = renderForm(d);
    const labels = [...row.querySelectorAll('.uc-field')];
    labels.forEach((l, i) => {
      const f = d.fields[i],
        el = l.querySelector('[data-control],input,select,textarea');
      el.required = !!f.required;
      if (!el.hasAttribute('aria-label')) el.setAttribute('aria-label', f.label);
      el.onfocus = () => {
        this.active = d;
        d.target = f;
        this.compose();
      };
      const syncField = () => {
        d.values[f.id] = this.controls.read(f, el);
        l.querySelector('small').textContent = this.controls.validate(
          f,
          d.values[f.id],
        );
        this.active = d;
        d.target = f;
        this.compose();
      };
      el.oninput = syncField;
      if (el.hasAttribute('data-control')) el.onclick = syncField;
      this.controls.mount?.(f, el, d.values[f.id], {
        onChange: syncField,
        dispose: (fn) => this.cleanups.push(fn),
      });
      el.onchange = () => {
        if (!this.controls.validate(f, d.values[f.id])) {
          d.target = d.next() ?? (d.free ? null : f);
          this.compose();
        }
      };
    });
    row.querySelectorAll('[data-action]').forEach(
      (btn) => {
        const i = Number(btn.dataset.action);
        btn.onclick = () =>
          this.run(async () => {
            const a = d.block.actions[i];
            if (a.type === 'submit' && d.next()) {
              labels.forEach(
                (l, j) =>
                  (l.querySelector('small').textContent =
                    this.controls.validate(
                      d.fields[j],
                      d.values[d.fields[j].id],
                    )),
              );
              labels[d.fields.indexOf(d.next())].scrollIntoView({
                block: 'center',
              });
              this.active = d;
              d.target = d.next();
              this.compose();
              return;
            }
            await this.api.performAction(this.id, {
              blockId: d.block.id,
              actionId: a.id,
              values: a.type === 'submit' ? d.result() : d.values,
            });
            d.status = a.type === 'submit' ? 'Submitted' : 'Cancelled';
            await this.refresh();
          });
      },
    );
    d.row = row;
  }
  compose() {
    const rawActive =
      this.active?.status === 'draft' ? this.active : null;
    const lockedByForm =
      Boolean(rawActive) &&
      rawActive.fields.length > 1 &&
      !this.features.adaptiveComposer;
    const d = lockedByForm ? null : rawActive;
    if (!this.features.adaptiveComposer && rawActive?.fields?.length !== 1)
      this.active = lockedByForm ? rawActive : null;
    const f = d?.target,
      form = this.q('.dock form');
    if (lockedByForm) {
      form.classList.remove('expanded');
      form.classList.add('is-locked');
      form.innerHTML =
        '<div class="entry"><textarea rows="1" disabled placeholder="Complete or cancel the form above to continue chatting"></textarea><button class="solid send" disabled aria-label="Send">' +
        icon('send') +
        '</button></div>';
      return;
    }
    form.classList.remove('is-locked');
    const isReq = Boolean(
      d?.block?.payload?.data?.isrequired ??
        d?.block?.payload?.data?.isRequired ??
        f?.isrequired ??
        f?.isRequired ??
        f?.required,
    );
    form.innerHTML =
      (f
        ? '<div class="guide"><b>' +
          e(f.label) +
          '</b>' +
          (!isReq && (d.free || d.fields.length === 1)
            ? '<button type="button" data-mode>' +
              (d.fields.length === 1 ? 'Others' : 'Type a message') +
              '</button>'
            : '') +
          '</div>'
        : d
          ? '<div class="guide"><b>' +
            (d.fields.length === 1
              ? 'Others'
              : 'Edit by label, e.g. ' + e(d.fields[0].label) + ': …') +
            '</b><button type="button" data-mode>' +
            (d.fields.length === 1 ? 'Use control' : 'Use controls') +
            '</button></div>'
          : '') +
      (f ? '' : '<div class="attachments"></div>') +
      '<div class="entry">' +
      (f
        ? this.controls.render(f, d.values[f.id])
        : '<button type="button" aria-label="Attach files">' +
          icon('plus') +
          '</button><input hidden type="file" multiple><textarea rows="1" placeholder="' +
          e(d?.fields?.length === 1
            ? 'Write your own answer...'
            : this.placeholder) +
          '">' +
          e(this.text) +
          '</textarea><button type="button" class="mic-btn" aria-label="Voice input" title="Voice input">' +
          icon('mic') +
          '</button><button type="button" class="expand-btn" aria-label="' +
          (this.expanded ? 'Collapse composer' : 'Expand composer') +
          '" title="' +
          (this.expanded ? 'Collapse' : 'Expand') +
          '">' +
          icon(this.expanded ? 'collapse' : 'expand') +
          '</button>') +
      '<button class="solid send" aria-label="' +
      (f ? 'Apply field' : 'Send') +
      '">' +
      icon('send') +
      '</button></div>';
    form.classList.toggle('expanded', !f && this.expanded);
    const field = form.querySelector(
      '.entry [data-control],.entry input:not([hidden]),textarea,select',
    );
    field.setAttribute('aria-label', f?.label ?? 'Message');
    if (f) {
      this.controls.mount?.(f, field, d.values[f.id], {
        onChange: () => {
          d.values[f.id] = this.controls.read(f, field);
        },
        dispose: (fn) => this.cleanups.push(fn),
      });
    }
    if (form.querySelector('[data-mode]'))
      form.querySelector('[data-mode]').onclick = () => {
        d.target = f ? null : (d.next() ?? d.fields[0]);
        this.compose();
      };
    if (!f) {
      const autoSize = () => {
        if (this.expanded) {
          field.style.height = '';
          return;
        }
        field.style.height = 'auto';
        field.style.height = Math.min(field.scrollHeight, 200) + 'px';
      };
      field.oninput = () => {
        this.text = field.value;
        autoSize();
      };
      autoSize();
      const expandBtn = form.querySelector('.expand-btn');
      expandBtn.onclick = () => {
        this.expanded = !this.expanded;
        form.classList.toggle('expanded', this.expanded);
        expandBtn.innerHTML = icon(this.expanded ? 'collapse' : 'expand');
        expandBtn.setAttribute(
          'aria-label',
          this.expanded ? 'Collapse composer' : 'Expand composer',
        );
        expandBtn.title = this.expanded ? 'Collapse' : 'Expand';
        autoSize();
        field.focus();
      };
      const micBtn = form.querySelector('.mic-btn');
      if (micBtn && !this.features.voice) micBtn.remove();
      else if (micBtn) {
        micBtn.onclick = () => {
          const Speech =
            window.SpeechRecognition || window.webkitSpeechRecognition;
          if (!Speech) {
            this.q('[role=alert]').textContent =
              'Voice input is not supported in this browser.';
            return;
          }
          if (this.recognition) {
            this.recognition.stop();
            return;
          }
          const rec = new Speech();
          rec.lang = this.speechLang;
          rec.interimResults = false;
          this.recognition = rec;
          micBtn.classList.add('is-listening');
          rec.onresult = (ev) => {
            const said = ev.results?.[0]?.[0]?.transcript || '';
            if (said) {
              this.text = (this.text ? this.text + ' ' : '') + said;
              field.value = this.text;
              autoSize();
            }
          };
          rec.onerror = () => {
            micBtn.classList.remove('is-listening');
            this.recognition = null;
          };
          rec.onend = () => {
            micBtn.classList.remove('is-listening');
            this.recognition = null;
          };
          rec.start();
        };
      }
      const file = form.querySelector('[type=file]');
      if (this.features.attachments)
        form.querySelector('.entry button').onclick = () => file.click();
      else {
        form.querySelector('.entry button').remove();
        file.remove();
      }
      const chips = form.querySelector('.attachments');
      const show = () => {
        chips.hidden = !this.files.length;
        chips.innerHTML = this.files
          .map((x, idx) => {
            const ext = (x.name.includes('.') ? x.name.split('.').pop() : 'FILE')
              .slice(0, 6)
              .toUpperCase();
            return (
              '<div class="attachment-chip"><span class="uc-file-badge">' +
              e(ext) +
              '</span><span class="chip-name" title="' +
              e(x.name) +
              '">' +
              e(x.name) +
              '</span><button type="button" data-remove="' +
              idx +
              '" aria-label="Remove ' +
              e(x.name) +
              '">×</button></div>'
            );
          })
          .join('');
      };
      chips.onclick = (ev) => {
        const btn = ev.target.closest('[data-remove]');
        if (!btn) return;
        this.files.splice(Number(btn.dataset.remove), 1);
        show();
      };
      file.onchange = () => {
        this.files = [...this.files, ...file.files];
        file.value = '';
        show();
      };
      show();
    }
    field.onkeydown = (ev) => {
      if (
        ev.key === 'Enter' &&
        !ev.shiftKey &&
        !ev.isComposing &&
        (field.tagName !== 'SELECT' || d?.fields?.length === 1)
      ) {
        ev.preventDefault();
        form.requestSubmit();
      }
    };
  }
  async send(prompt) {
    const d = this.active,
      f = d?.target;
    if (f) {
      const el = this.q(
        '.entry [data-control],.entry input,.entry select,.entry textarea',
      );
      const v = this.controls.read(f, el);
      const err = this.controls.validate(f, v);
      if (err || el.validity?.badInput)
        throw Error(err || 'Enter a valid value');
      d.values[f.id] = v;
      if (d.fields.length === 1 && !d.next()) {
        const submit = d.block.actions?.find((a) => a.type === 'submit');
        if (submit) {
          await this.api.performAction(this.id, {
            blockId: d.block.id,
            actionId: submit.id,
            values: d.result(),
          });
          d.status = 'Submitted';
          this.active = null;
          await this.refresh();
          return;
        }
      }
      d.target = d.next() ?? (d.free ? null : f);
      this.bindCard(d.row, d);
      this.compose();
      d.row.scrollIntoView({ block: 'nearest' });
      return;
    }
    const text = prompt ?? this.text.trim();
    if (!text && !this.files.length) return;
    const files = [...this.files];
    const msg = buildUserMessage(text, files, (t) => this.detectors.detect(t));
    const fileBlocks = msg.blocks.filter((b) => b.metadata?.filename);
    fileBlocks.forEach((b, i) => {
      if (files[i] instanceof Blob) this.fileCache.set(b.id, files[i]);
    });
    if (d && d.fields.length === 1 && !f) {
      const cancel = d.block.actions?.find((a) => a.type === 'cancel');
      if (cancel)
        await this.api.performAction(this.id, {
          blockId: d.block.id,
          actionId: cancel.id,
          values: d.values,
        });
      d.status = 'Cancelled';
      this.active = null;
    } else if (d && d.apply(text)) {
      msg.context = { ...msg.context, editedBlockId: d.block.id };
      this.bindCard(d.row, d);
    }
    if (!this.id)
      this.id = (
        await this.api.createChat(text.slice(0, 48) || 'New chat', this.project)
      ).id;
    const box = this.q('article');
    const sendBtn = this.q('.dock .send');
    const ta = this.q('.dock textarea');
    const thinking = document.createElement('div');
    thinking.className = 'thinking';
    thinking.innerHTML = '<span></span><span></span><span></span>';
    let aborted = false;
    this.generating = true;
    this.abortGen = () => {
      aborted = true;
    };
    if (ta) ta.disabled = true;
    if (sendBtn) {
      sendBtn.type = 'button';
      sendBtn.classList.add('is-stop');
      sendBtn.setAttribute('aria-label', 'Stop generating');
      sendBtn.innerHTML = icon('stop');
      sendBtn.onclick = () => this.abortGen?.();
    }
    if (box) {
      box.append(thinking);
      box.scrollTop = box.scrollHeight;
    }
    try {
      await Promise.race([
        this.api.sendMessage(this.id, msg),
        new Promise((_, reject) => {
          const prev = this.abortGen;
          this.abortGen = () => {
            prev?.();
            reject(new Error('__aborted__'));
          };
        }),
      ]);
      if (!aborted) {
        this.text = '';
        this.files = [];
        this.expanded = false;
      }
    } catch (err) {
      if (err?.message !== '__aborted__') throw err;
    } finally {
      this.generating = false;
      this.abortGen = null;
      thinking.remove();
      if (ta) ta.disabled = false;
      if (sendBtn) {
        sendBtn.type = 'submit';
        sendBtn.classList.remove('is-stop');
        sendBtn.onclick = null;
      }
    }
    await this.refresh();
  }
}

// The original package's name for the same class.
export { ChatUI as UniversalChatUI };

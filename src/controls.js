// Form controls. Each control renders HTML for one field and, when it needs
// behaviour, attaches listeners in mount(). No inline event handlers, so the
// widget works on pages with a strict Content-Security-Policy.
import { escapeHtml as e } from './safe.js';

const attr = (name, v) => (v == null || v === '' ? '' : ` ${name}="${e(v)}"`);
const opts = (f) => (Array.isArray(f.options) ? f.options : []).map(optionOf);

// An option may be a plain string or { value, label }.
export function optionOf(o) {
  if (o && typeof o === 'object') return { value: String(o.value ?? o.label), label: String(o.label ?? o.value) };
  return { value: String(o), label: String(o) };
}

export function searchableSelect(options, value, placeholder = 'Search or select…') {
  const list = options.map(optionOf);
  const current = list.find((o) => o.value === String(value ?? ''));
  return (
    '<div data-control class="uc-sdrop" data-value="' + e(value ?? '') +
    '" data-options="' + e(JSON.stringify(list)) +
    '"><input type="text" class="uc-sdrop-input" value="' + e(current?.label ?? value ?? '') +
    '" placeholder="' + e(placeholder) + '" autocomplete="off" aria-label="' + e(placeholder) +
    '"><span class="uc-sdrop-arrow" aria-hidden="true">▾</span><div class="uc-sdrop-menu" hidden>' +
    list
      .map(
        (o) =>
          '<button type="button" data-opt="' + e(o.value) + '" class="' +
          (o.value === String(value ?? '') ? 'selected' : '') + '">' + e(o.label) + '</button>',
      )
      .join('') +
    '</div></div>'
  );
}

const readSelect = (el) => el.dataset.value ?? '';

// Buttons that pick one value (segmented / radio / yes-no).
function choiceButtons(f, value, choices) {
  return (
    '<div data-control class="uc-choice" role="radiogroup" data-value="' + e(value ?? '') + '">' +
    choices
      .map(
        (o) =>
          '<button type="button" role="radio" aria-checked="' + (String(value) === o.value) +
          '" data-choice="' + e(o.value) + '" class="' + (String(value) === o.value ? 'solid' : '') +
          '">' + e(o.label) + '</button>',
      )
      .join('') +
    '</div>'
  );
}
function mountChoice(el, _f, _v, ctx) {
  const onClick = (ev) => {
    const b = ev.target.closest?.('[data-choice]');
    if (!b || b.disabled) return;
    el.dataset.value = b.dataset.choice;
    for (const x of el.querySelectorAll('[data-choice]')) {
      const on = x === b;
      x.classList.toggle('solid', on);
      x.setAttribute('aria-checked', String(on));
    }
    ctx?.onChange?.();
  };
  el.addEventListener('click', onClick);
  ctx?.dispose?.(() => el.removeEventListener('click', onClick));
}

const YES_NO = [
  { value: 'true', label: 'Yes' },
  { value: 'false', label: 'No' },
];

export function defaultControls() {
  const controls = new Map();
  for (const type of ['text', 'email', 'url', 'tel', 'date', 'time', 'datetime-local', 'month', 'number', 'color']) {
    controls.set(type, {
      render: (f, v) =>
        '<input type="' + type + '"' + attr('value', v) +
        (type === 'number' ? ' step="' + e(f.step ?? 'any') + '"' + attr('min', f.min) + attr('max', f.max) : '') +
        attr('placeholder', f.placeholder) + '>',
    });
  }
  controls.set('checkbox', {
    render: (f, v) => '<input type="checkbox"' + (v === true ? ' checked' : '') + '>',
    read: (el) => el.checked,
  });
  controls.set('textarea', {
    render: (f, v) => '<textarea rows="2"' + attr('placeholder', f.placeholder) + '>' + e(v) + '</textarea>',
  });
  controls.set('select', {
    render: (f, v) => searchableSelect(f.options ?? [], v, 'Search ' + (f.label || 'options') + '…'),
    read: readSelect,
  });
  for (const type of ['radio', 'segmented']) {
    controls.set(type, { render: (f, v) => choiceButtons(f, v, opts(f)), read: readSelect, mount: mountChoice });
  }
  controls.set('yes-no', {
    render: (f, v) => choiceButtons(f, v == null || v === '' ? '' : String(v), YES_NO),
    read: (el) => (el.dataset.value === 'true' ? true : el.dataset.value === 'false' ? false : null),
    mount: mountChoice,
  });
  controls.set('toggle', {
    render: (f, v) =>
      '<label data-control class="uc-toggle"><input type="checkbox"' + (v === true ? ' checked' : '') +
      '><span>' + (v === true ? 'On' : 'Off') + '</span></label>',
    read: (el) => el.querySelector('input').checked,
    mount: (el, _f, _v, ctx) => {
      const input = el.querySelector('input');
      const onChange = () => {
        el.querySelector('span').textContent = input.checked ? 'On' : 'Off';
        ctx?.onChange?.();
      };
      input.addEventListener('change', onChange);
      ctx?.dispose?.(() => input.removeEventListener('change', onChange));
    },
  });
  controls.set('multi-select', {
    render: (f, v) => {
      const picked = new Set((Array.isArray(v) ? v : []).map(String));
      return (
        '<div data-control class="uc-checks">' +
        opts(f)
          .map(
            (o) =>
              '<label><input type="checkbox" value="' + e(o.value) + '"' +
              (picked.has(o.value) ? ' checked' : '') + '>' + e(o.label) + '</label>',
          )
          .join('') +
        '</div>'
      );
    },
    read: (el) => [...el.querySelectorAll('input:checked')].map((i) => i.value),
    mount: (el, _f, _v, ctx) => {
      const onChange = () => ctx?.onChange?.();
      el.addEventListener('change', onChange);
      ctx?.dispose?.(() => el.removeEventListener('change', onChange));
    },
  });
  controls.set('range', {
    render: (f, v) => {
      const val = v === '' || v == null ? f.min ?? 0 : v;
      return (
        '<div data-control class="uc-range"><input type="range"' + attr('min', f.min ?? 0) +
        attr('max', f.max ?? 100) + attr('step', f.step ?? 1) + attr('value', val) +
        '><output>' + e(val) + '</output></div>'
      );
    },
    read: (el) => el.querySelector('input').value,
    mount: (el, _f, _v, ctx) => {
      const input = el.querySelector('input');
      const onInput = () => {
        el.querySelector('output').textContent = input.value;
        ctx?.onChange?.();
      };
      input.addEventListener('input', onInput);
      ctx?.dispose?.(() => input.removeEventListener('input', onInput));
    },
  });
  controls.set('rating', {
    render: (f, v) => {
      const max = Number(f.max ?? 5);
      const val = Number(v || 0);
      return (
        '<div data-control class="uc-rating" data-value="' + e(v ?? '') + '">' +
        Array.from({ length: max }, (_, i) =>
          '<button type="button" data-choice="' + (i + 1) + '" aria-label="' + (i + 1) + ' of ' + max + '">' +
          (i < val ? '★' : '☆') + '</button>',
        ).join('') +
        '</div>'
      );
    },
    read: (el) => el.dataset.value,
    mount: (el, _f, _v, ctx) => {
      const onClick = (ev) => {
        const b = ev.target.closest?.('[data-choice]');
        if (!b) return;
        const n = Number(b.dataset.choice);
        el.dataset.value = String(n);
        el.querySelectorAll('[data-choice]').forEach((x, i) => (x.textContent = i < n ? '★' : '☆'));
        ctx?.onChange?.();
      };
      el.addEventListener('click', onClick);
      ctx?.dispose?.(() => el.removeEventListener('click', onClick));
    },
  });
  for (const [type, tag] of [['currency', '₹'], ['percentage', '%']]) {
    controls.set(type, {
      render: (f, v) =>
        '<div data-control class="uc-affix"><span>' + e(f.unit ?? tag) + '</span><input type="number" step="any"' +
        attr('min', f.min) + attr('max', f.max) + attr('value', v) + attr('placeholder', f.placeholder) + '></div>',
      read: (el) => el.querySelector('input').value,
      mount: (el, _f, _v, ctx) => {
        const onInput = () => ctx?.onChange?.();
        el.addEventListener('input', onInput);
        ctx?.dispose?.(() => el.removeEventListener('input', onInput));
      },
    });
  }
  controls.set('date-range', {
    render: (f, v) =>
      '<div data-control class="uc-daterange"><input type="date" aria-label="From"' + attr('value', v?.from) +
      '><span>to</span><input type="date" aria-label="To"' + attr('value', v?.to) + '></div>',
    read: (el) => {
      const [a, b] = el.querySelectorAll('input');
      return a.value || b.value ? { from: a.value, to: b.value } : '';
    },
    mount: (el, _f, _v, ctx) => {
      const onInput = () => ctx?.onChange?.();
      el.addEventListener('input', onInput);
      ctx?.dispose?.(() => el.removeEventListener('input', onInput));
    },
  });
  return controls;
}

export const CHOICE_TYPES = new Set(['select', 'radio', 'segmented']);
export const NUMBER_TYPES = new Set(['number', 'range', 'rating', 'currency', 'percentage']);

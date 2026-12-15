import { escapeHtml as e } from './safe.js';
import { defaultControls, optionOf, CHOICE_TYPES, NUMBER_TYPES } from './controls.js';

export { searchableSelect, optionOf } from './controls.js';

const isRequired = (f) => Boolean(f.isrequired ?? f.isRequired ?? f.required);
const empty = (v) =>
  v == null || (typeof v === 'string' && v.trim() === '') || (Array.isArray(v) && !v.length);

// The starting value of a field when the server gives none.
export function blankValue(f) {
  if (f.type === 'checkbox' || f.type === 'toggle') return false;
  if (f.type === 'multi-select') return [];
  if (f.type === 'yes-no') return null;
  return '';
}

export function validate(f, v) {
  if (f.type === 'checkbox' || f.type === 'toggle') {
    if (typeof v !== 'boolean' && !empty(v)) return 'Invalid value';
    return v === true || !isRequired(f) || f.type === 'toggle' ? '' : 'Check this box';
  }
  if (f.type === 'yes-no') {
    if (typeof v === 'boolean') return '';
    return empty(v) && !isRequired(f) ? '' : 'Choose Yes or No';
  }
  if (empty(v)) return isRequired(f) ? 'Required' : '';
  if (f.type === 'multi-select') {
    if (!Array.isArray(v)) return 'Choose from the list';
    const allowed = new Set((f.options ?? []).map((o) => optionOf(o).value));
    if (v.some((x) => !allowed.has(String(x)))) return 'Choose from the list';
    if (f.min != null && v.length < f.min) return 'Choose at least ' + f.min;
    if (f.max != null && v.length > f.max) return 'Choose at most ' + f.max;
    return '';
  }
  if (f.type === 'date-range') {
    if (typeof v !== 'object' || !isDate(v.from) || !isDate(v.to)) return 'Choose both dates';
    return v.from <= v.to ? '' : 'The end date is before the start date';
  }
  if (NUMBER_TYPES.has(f.type)) {
    if (!['string', 'number'].includes(typeof v) || !Number.isFinite(Number(v))) return 'Enter a number';
    if (f.min != null && Number(v) < f.min) return 'Minimum ' + f.min;
    if (f.max != null && Number(v) > f.max) return 'Maximum ' + f.max;
    if (f.integer && !Number.isInteger(Number(v))) return 'Enter a whole number';
    return '';
  }
  if (typeof v !== 'string' && typeof v !== 'number') return 'Enter text';
  if (f.type === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) return 'Enter a valid email';
  if (f.type === 'url' && !/^https?:\/\/[^\s]+$/i.test(v)) return 'Enter an HTTP or HTTPS address';
  if (f.type === 'date' && !isDate(v)) return 'Use a valid date (YYYY-MM-DD)';
  if (f.type === 'time' && !/^([01]\d|2[0-3]):[0-5]\d$/.test(v)) return 'Use HH:MM';
  if (CHOICE_TYPES.has(f.type)) {
    const list = (f.options ?? []).map(optionOf);
    if (!list.some((o) => o.value === String(v)))
      return 'Choose ' + list.map((o) => o.label).join(', ');
  }
  if (f.pattern && !new RegExp('^(?:' + f.pattern + ')$').test(String(v)))
    return f.patternMessage || 'Check the format';
  if (f.maxLength && String(v).length > f.maxLength) return 'At most ' + f.maxLength + ' characters';
  return '';
}

function isDate(v) {
  return (
    typeof v === 'string' &&
    /^\d{4}-\d\d-\d\d$/.test(v) &&
    Number.isFinite(Date.parse(v)) &&
    new Date(v).toISOString().slice(0, 10) === v
  );
}

export class ControlRegistry extends Map {
  constructor() {
    super(defaultControls());
  }
  register(type, definition) {
    const prev = this.get(type);
    const raw = typeof definition === 'function' ? { render: definition } : definition;
    const spec = prev && !raw?.render ? { ...prev, ...raw } : raw;
    if (!type || typeof spec?.render !== 'function') throw TypeError('Expected a control renderer');
    this.set(type, spec);
    return this;
  }
  render(f, value) {
    return this.get(f.type).render(f, value);
  }
  mount(f, el, value, ctx) {
    return this.get(f.type)?.mount?.(el, f, value, ctx);
  }
  read(f, el) {
    const spec = this.get(f.type);
    return spec.read ? spec.read(el, f) : el.type === 'checkbox' ? el.checked : el.value;
  }
  validate(f, v) {
    const custom = this.get(f.type)?.validate;
    if (custom && !empty(v)) return custom(v, f) ?? '';
    return validate(f, v);
  }
}

export class Draft {
  constructor(block, interaction, registry = new ControlRegistry()) {
    this.controls = registry;
    this.block = block;
    this.fields = block.payload.data.fields;
    this.values = Object.fromEntries(this.fields.map((f) => [f.id, f.value ?? blankValue(f)]));
    if (
      !this.fields.length ||
      new Set(this.fields.map((f) => f.id)).size !== this.fields.length ||
      this.fields.some(
        (f) =>
          !registry.has(f.type) ||
          !f.id ||
          !f.label ||
          ((CHOICE_TYPES.has(f.type) || f.type === 'multi-select') && !Array.isArray(f.options)),
      )
    )
      throw Error('Invalid form');
    this.status = 'draft';
    this.free = interaction?.allowFreeText !== false;
    this.target = this.fields.find((f) => f.id === interaction?.targetFieldId) ?? this.next();
  }
  next() {
    return this.fields.find((f) => this.controls.validate(f, this.values[f.id]));
  }
  result() {
    return Object.fromEntries(
      this.fields.map((f) => {
        const v = this.values[f.id];
        return [f.id, NUMBER_TYPES.has(f.type) ? (empty(v) ? null : Number(v)) : v];
      }),
    );
  }
  // Fill fields from typed text such as "Gender: female, children 2".
  // Field ids and labels are both accepted, so this works for every form.
  apply(text) {
    const aliases = new Map(
      this.fields.flatMap((f) => [f.id, f.label].map((k) => [String(k).toLowerCase(), f])),
    );
    const names = [...aliases.keys()]
      .sort((a, b) => b.length - a.length)
      .map((s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
    const re = new RegExp(
      '(?:^|[,;\\n]\\s*|\\band\\s+)(?:(?:change|set|update)\\s+)?(?:the\\s+)?(' +
        names.join('|') +
        ')(?:\\s*(?:=|:)\\s*|\\s+(?:to\\s+|is\\s+)?)',
      'gi',
    );
    const matches = [...text.matchAll(re)];
    if (!matches.length) return false;
    const updates = matches.map((m, i) => {
      const f = aliases.get(m[1].toLowerCase());
      let v = text.slice(m.index + m[0].length, matches[i + 1]?.index).trim();
      if (CHOICE_TYPES.has(f.type)) {
        const o = (f.options ?? [])
          .map(optionOf)
          .find((x) => x.value.toLowerCase() === v.toLowerCase() || x.label.toLowerCase() === v.toLowerCase());
        v = o ? o.value : v;
      }
      if (['checkbox', 'toggle', 'yes-no'].includes(f.type))
        v = /^(yes|true|on|y)$/i.test(v) ? true : /^(no|false|off|n)$/i.test(v) ? false : v;
      if (f.type === 'multi-select') v = v.split(/\s*,\s*|\s+and\s+/).filter(Boolean);
      const error = this.controls.validate(f, v);
      if (error) throw Error(f.label + ': ' + error);
      return [f.id, v];
    });
    Object.assign(this.values, Object.fromEntries(updates));
    this.target = this.next();
    return true;
  }
}

export function renderForm(d) {
  const locked = d.status !== 'draft';
  const data = d.block.payload?.data ?? {};
  const formRequired = Boolean(data.isrequired ?? data.isRequired);
  return (
    '<section class="uc-card">' +
    (data.title ? '<h3>' + e(data.title) + '</h3>' : '') +
    (data.description ? '<p class="uc-muted">' + e(data.description) + '</p>' : '') +
    '<fieldset ' + (locked ? 'disabled' : '') + '>' +
    d.fields
      .map(
        (f, i) =>
          '<div class="uc-field" data-index="' + i + '"><span class="uc-field-label">' + e(f.label) +
          (isRequired(f) ? ' *' : '') + '</span>' +
          (f.help ? '<span class="uc-help">' + e(f.help) + '</span>' : '') +
          d.controls.render(f, d.values[f.id]) +
          '<small role="status"></small></div>',
      )
      .join('') +
    '</fieldset><footer>' +
    (locked
      ? e(d.status)
      : (d.block.actions ?? [])
          .filter((a) => !(formRequired && a.type === 'cancel'))
          .map(
            (a) =>
              '<button type="button" data-action="' + d.block.actions.indexOf(a) + '" class="' +
              (a.type === 'submit' ? 'solid' : '') + '">' + e(a.label) + '</button>',
          )
          .join('')) +
    '</footer></section>'
  );
}

import { it } from 'node:test';
import assert from 'node:assert/strict';
import { Draft, validate, ControlRegistry, blocks } from '../src/index.js';

const leaveForm = () =>
  blocks.form({
    title: 'A few details',
    fields: [
      { id: 'gender', label: 'Gender', type: 'segmented', options: ['female', 'male'], required: true },
      {
        id: 'status',
        label: 'Marital status',
        type: 'select',
        options: [{ value: 'married', label: 'Married' }, { value: 'unmarried', label: 'Not married' }],
        required: true,
      },
      { id: 'children', label: 'Surviving children', type: 'number', min: 0, integer: true, required: true },
      { id: 'permanent', label: 'Permanent employee', type: 'yes-no', required: true },
    ],
  });

it('walks through fields in order and returns typed values', () => {
  const d = new Draft(leaveForm());
  assert.equal(d.target.id, 'gender');
  assert.equal(d.apply('Gender: Female, marital status: not married, children 2, permanent: yes'), true);
  assert.equal(d.next(), undefined);
  assert.deepEqual(d.result(), { gender: 'female', status: 'unmarried', children: 2, permanent: true });
});

it('refuses values that are not on the list', () => {
  const d = new Draft(leaveForm());
  assert.throws(() => d.apply('Gender: other'), /Gender: Choose female, male/);
  assert.equal(d.values.gender, '');
});

it('rejects broken forms', () => {
  const f = leaveForm();
  f.payload.data.fields.push({ id: 'gender', label: 'Again', type: 'text' });
  assert.throws(() => new Draft(f), /Invalid form/);
  const g = leaveForm();
  g.payload.data.fields[0].type = 'signature-pad';
  assert.throws(() => new Draft(g), /Invalid form/);
});

it('checks every control type', () => {
  const bad = [
    [{ type: 'date' }, '2025-02-29'],
    [{ type: 'time' }, '24:00'],
    [{ type: 'email' }, 'abc'],
    [{ type: 'url' }, 'javascript:alert(1)'],
    [{ type: 'checkbox', required: true }, false],
    [{ type: 'yes-no', required: true }, null],
    [{ type: 'number', min: 0 }, -1],
    [{ type: 'number', integer: true }, 1.5],
    [{ type: 'currency' }, 'ten'],
    [{ type: 'rating', max: 5 }, 6],
    [{ type: 'radio', options: ['a', 'b'] }, 'c'],
    [{ type: 'multi-select', options: ['a', 'b'] }, ['a', 'z']],
    [{ type: 'date-range' }, { from: '2025-03-10', to: '2025-03-01' }],
    [{ type: 'text', pattern: '[A-Z]{3}' }, 'ab'],
  ];
  for (const [f, v] of bad) assert.ok(validate(f, v), JSON.stringify([f, v]));
  const good = [
    [{ type: 'yes-no', required: true }, false],
    [{ type: 'toggle' }, false],
    [{ type: 'number', min: 1 }, ''],
    [{ type: 'multi-select', options: [{ value: 'a', label: 'A' }] }, ['a']],
    [{ type: 'date-range' }, { from: '2025-03-01', to: '2025-03-10' }],
    [{ type: 'select', options: [{ value: 'x', label: 'Ex' }] }, 'x'],
  ];
  for (const [f, v] of good) assert.equal(validate(f, v), '', JSON.stringify([f, v]));
});

it('renders controls with escaped text and no inline scripts', () => {
  const reg = new ControlRegistry();
  const evil = '"><img src=x onerror=alert(1)>';
  for (const type of reg.keys()) {
    const html = reg.render({ id: 'x', label: evil, type, options: [evil, 'b'], placeholder: evil }, evil);
    assert.ok(!/<img/i.test(html), type + ' leaked markup');
    // Ignore the (escaped) contents of attribute values; look only at attribute names.
    // Escaped text between tags is harmless, so only real tags are checked.
    const tags = (html.replace(/"[^"]*"/g, '""').match(/<[^>]*>/g) ?? []).join('');
    assert.ok(!/\son\w+=/i.test(tags), type + ' has an inline handler');
  }
});

it('lets apps add their own controls', () => {
  const reg = new ControlRegistry();
  reg.register('priority', {
    render: () => '<input type="number">',
    validate: (v) => (['1', '2', '3'].includes(String(v)) ? '' : 'Choose 1 to 3'),
  });
  assert.equal(reg.validate({ type: 'priority' }, '5'), 'Choose 1 to 3');
  assert.equal(reg.validate({ type: 'priority' }, '2'), '');
});

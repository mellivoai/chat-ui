// A pretend backend so the widget can be tried without a server.
// It shows the pattern a real chatbot uses: ask for missing details with a
// form, then answer with Markdown, a table and sources.
import { ChatUI, blocks as b } from '../src/index.js';

const RULES = [
  { title: 'Rule 43: Maternity leave', detail: 'Leave Rules, page 41', quote: 'Maternity leave of 180 days on full pay.' },
  { title: 'Rule 43(3): Miscarriage or abortion', detail: 'Leave Rules, page 42' },
];

const detailsForm = () =>
  b.form({
    title: 'A few details',
    description: 'Needed to work out your entitlement.',
    submitLabel: 'Work it out',
    cancelLabel: 'Not now',
    fields: [
      { id: 'gender', label: 'Gender', type: 'segmented', options: [{ value: 'female', label: 'Female' }, { value: 'male', label: 'Male' }], required: true },
      { id: 'reason', label: 'Leave for', type: 'select', options: [{ value: 'delivery', label: 'Delivery' }, { value: 'miscarriage', label: 'Miscarriage or abortion' }], required: true },
      { id: 'children', label: 'Surviving children', type: 'number', min: 0, integer: true, required: true },
      { id: 'permanent', label: 'Permanent employee', type: 'yes-no', required: true },
      { id: 'dates', label: 'Planned dates', type: 'date-range', help: 'Optional' },
    ],
  });

function answer(v) {
  if (v.gender !== 'female')
    return b.reply([b.notice('Maternity leave is only for women employees. See paternity leave instead.', { tone: 'warning', title: 'Not eligible' })]);
  if (v.children >= 2)
    return b.reply([
      b.markdown('You are **not eligible**: maternity leave is for women with **fewer than two** surviving children.'),
      b.sources(RULES.slice(0, 1)),
    ]);
  const days = v.reason === 'delivery' ? 180 : 45;
  return b.reply([
    b.markdown(`You are eligible for **${days} days** of maternity leave on full pay.\n\n- It does not reduce your leave balance\n- It counts as service for pension`),
    b.table({
      title: 'Maternity leave',
      columns: [{ field: 'case', title: 'Case' }, { field: 'days', title: 'Days', type: 'number' }, { field: 'cert', title: 'Certificate needed' }],
      rows: [
        { case: 'Delivery', days: 180, cert: 'No' },
        { case: 'Miscarriage or abortion', days: 45, cert: 'Yes' },
      ],
    }),
    b.sources(RULES),
  ]);
}

const chat = new ChatUI({
  container: '#chat',
  appName: 'Leave assistant',
  theme: { mode: 'dark', primaryColor: '#7c8cff' },
  welcome: 'Ask about your leave',
  suggestions: ['Am I eligible for maternity leave?', 'Show the leave table'],
  footnote: 'Demo: answers come from a pretend backend.',
  onSendMessage: async (message) => {
    const text = message.blocks.map((x) => x.payload?.data).join(' ').toLowerCase();
    await new Promise((r) => setTimeout(r, 400));
    if (text.includes('table')) return answer({ gender: 'female', reason: 'delivery', children: 0 });
    if (text.includes('matern') || text.includes('eligible'))
      return b.reply([b.markdown('I need a few details to answer exactly.'), detailsForm()]);
    return "I can answer questions about leave. Try **Am I eligible for maternity leave?**";
  },
  onAction: async (action) => (action.actionId === 'submit' ? answer(action.values) : 'No problem.'),
});
await chat.mount();
window.demoChat = chat;

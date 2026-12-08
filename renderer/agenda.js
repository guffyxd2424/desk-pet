// the "today" card that pops up above the pet: up to 4 things, then "and N more"

// in the "How your pet reacts" guide the card is shown with made-up sample things
if (!window.todo && new URLSearchParams(location.search).has('demo')) {
  const at = (h, m) => { const d = new Date(); d.setHours(h, m, 0, 0); return d.getTime(); };
  const cal = [{ kind: 'calendar' }], sheet = [{ kind: 'sheet' }];
  const sample = {
    now: Date.now(),
    today: [
      { title: 'Team standup', start: at(10, 0), sources: cal },
      { title: 'Send the invoice', start: at(14, 30), sources: sheet },
      { title: 'Water the plants', sources: sheet },
      { title: 'Call the bank', sources: sheet },
    ],
    overdue: [{ title: 'Pay the electricity bill', overdue: true, sources: sheet }],
    tomorrow: [{ title: 'Dentist', sources: cal }],
    week: [{ title: 'Gym' }, { title: 'Book club' }],
  };
  const tell = (msg) => window.parent.postMessage(msg, '*');
  window.todo = {
    get: () => Promise.resolve(sample), onUpdate: () => {}, open: () => {}, hover: () => {},
    close: () => tell({ type: 'agenda-close' }), size: (h) => tell({ type: 'agenda-size', h }),
  };
}
const MAX = 4;
const $ = (id) => document.getElementById(id);
const clock = (ms) => new Date(ms).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });

function row(it, when, whenClass) {
  const d = document.createElement('div');
  d.className = 'item' + (it.past ? ' past' : '');
  const w = document.createElement('span'); w.className = 'when' + (whenClass ? ' ' + whenClass : ''); w.textContent = when;
  const t = document.createElement('span'); t.className = 'what';
  const ti = document.createElement('span'); ti.className = 'title';
  // 📅 for calendar events, ✏️ for tasks from a sheet or Excel file
  const isEvent = (it.sources || []).some((x) => x.kind === 'calendar');
  ti.textContent = (isEvent ? '📅 ' : '✏️ ') + it.title;
  t.append(ti); d.append(w, t);
  return d;
}

function render(s) {
  if (!s) return;
  const now = new Date(s.now);
  $('head').textContent = 'Today · ' + now.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' });
  // things with a time first, then today's all-day things, then overdue ones
  const todayOpen = s.today.filter((it) => !it.mark);
  const open = [...todayOpen.filter((it) => it.start), ...todayOpen.filter((it) => !it.start), ...s.overdue.filter((it) => !it.mark)];
  const isEvent = (it) => (it.sources || []).some((x) => x.kind === 'calendar');
  const events = open.filter((it) => !it.overdue && isEvent(it)).length;
  const tasks = open.filter((it) => !it.overdue && !isEvent(it)).length;
  const over = open.filter((it) => it.overdue).length;
  const parts = [];
  if (events) parts.push(events + (events === 1 ? ' event' : ' events'));
  if (tasks) parts.push(tasks + (tasks === 1 ? ' task' : ' tasks'));
  if (over) parts.push(over + ' overdue');
  $('sum').textContent = parts.join(' · ');
  const list = $('list');
  list.textContent = '';
  open.slice(0, MAX).forEach((it) => list.append(it.overdue ? row(it, 'Overdue', 'overdue') : row(it, it.start ? clock(it.start) : 'Today')));
  if (!open.length) {
    const e = document.createElement('div'); e.className = 'empty';
    const done = s.today.filter((it) => it.mark).length;
    e.textContent = done ? 'All done for today! 🎉' : 'Nothing on for today 🌿';
    list.append(e);
  }
  $('more').textContent = open.length > MAX ? 'and ' + (open.length - MAX) + ' more…' : '';
  const tm = s.tomorrow.filter((it) => !it.mark);
  const wk = (s.week || []).filter((it) => !it.mark).length;
  $('foot').textContent = (tm.length ? 'Tomorrow: ' + (tm.length === 1 ? tm[0].title : tm.length + ' things, first ' + tm[0].title) : 'Tomorrow: nothing yet')
    + (wk ? ' · ' + wk + ' more this week' : '');
  requestAnimationFrame(() => window.todo.size(document.body.scrollHeight));
}

$('card').addEventListener('click', (e) => { if (e.target.id !== 'x') window.todo.open(); });
$('x').addEventListener('click', () => window.todo.close());
document.addEventListener('mouseenter', () => window.todo.hover(true));
document.addEventListener('mouseleave', () => window.todo.hover(false));
window.todo.onUpdate(render);
window.todo.get().then(render);

// the to-do window: today, tomorrow and overdue things from every link, and the links themselves
const $ = (id) => document.getElementById(id);
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
const clock = (ms) => new Date(ms).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
const shortDate = (ymd) => { const [y, m, d] = ymd.split('-').map(Number); return new Date(y, m - 1, d).toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' }); };
const KIND = { calendar: '📅', gsheet: '🟩', file: '📗', onedrive: '☁️', sharepoint: '☁️', 'file-link': '📗', link: '🔗' };
const FIELDS = [['date', 'Date'], ['title', 'Name'], ['time', 'Time'], ['status', 'Done / status'], ['repeat', 'Repeat']];

// little tags under each thing saying where it came from: 📅 Calendar, 🟩 a Google Sheet, 📗 an Excel file
const TAG_ICON = { calendar: '📅', gsheet: '🟩', excel: '📗' };
function sourceTags(it) {
  const box = el('span', 'src');
  for (const s of it.sources || [{ kind: it.kind, name: it.source }]) {
    box.append(el('span', 'tag tag-' + (s.kind || 'excel'), (TAG_ICON[s.kind] || '📗') + ' ' + s.name));
  }
  if (it.repeats) box.append(el('span', 'tag tag-plain', '↻ repeats'));
  if (it.location) box.append(el('span', 'tag tag-plain', '📍 ' + it.location));
  return box;
}

// one line that sums up the day across every calendar, sheet and Excel file
function summary(s) {
  const open = (list) => list.filter((it) => !it.mark);
  const today = open(s.today), over = open(s.overdue);
  const isEvent = (it) => (it.sources || []).some((x) => x.kind === 'calendar');
  const events = today.filter(isEvent).length, tasks = today.length - events;
  const parts = [];
  if (events) parts.push(events + (events === 1 ? ' event' : ' events'));
  if (tasks) parts.push(tasks + (tasks === 1 ? ' task' : ' tasks'));
  let text = parts.length ? 'Today: ' + parts.join(' and ') : 'Nothing left for today';
  if (over.length) text += ', plus ' + over.length + ' overdue';
  const next = today.find((it) => it.start && it.start > s.now);
  if (next) text += '. Next: ' + next.title + ' at ' + clock(next.start);
  const later = open(s.tomorrow).length + open(s.week || []).length;
  if (later) text += '. Coming up this week: ' + later + ' more';
  return text + '.';
}

function itemRow(it, when, whenClass) {
  const d = el('div', 'item' + (it.mark === 'crossed' ? ' crossed' : '') + (it.past ? ' past' : '') + ((it.sources || []).some((x) => x.kind === 'calendar') ? ' is-event' : ' is-task'));
  const tick = el('span', 'tick', it.mark === 'crossed' ? '✓' : '');
  const w = el('span', 'when' + (whenClass ? ' ' + whenClass : ''), when);
  const what = el('span', 'what');
  what.append(el('span', 'title', it.title), sourceTags(it));
  d.append(tick, w, what, el('span', 'again', 'click to remove'));
  d.title = it.mark === 'crossed' ? 'Click again to remove it from the list' : 'Click to cross it out';
  d.addEventListener('click', () => window.todo.mark(it.key));
  return d;
}

function section(title, items, whenOf, cls, emptyText) {
  const frag = document.createDocumentFragment();
  frag.append(el('h3', cls || '', title));
  const list = el('div', 'list' + (cls ? ' ' + cls : ''));
  if (!items.length) list.append(el('div', 'empty', emptyText));
  for (const it of items) list.append(itemRow(it, ...whenOf(it)));
  frag.append(list);
  return frag;
}

function renderLists(s) {
  const now = new Date(s.now);
  $('day').textContent = now.toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' });
  const box = $('lists');
  box.textContent = '';
  $('summary').textContent = s.sources.length ? summary(s) : '';
  $('summary').style.display = s.sources.length ? '' : 'none';
  if (!s.sources.length) {
    box.append(el('p', 'hint', 'Nothing linked yet. Add a Google Sheet, an Excel file or a Google Calendar below, and your day shows up here and above your pet.'));
  } else {
    if (s.overdue.length) box.append(section('Overdue', s.overdue, (it) => [shortDate(it.date).replace(/,.*$/, ''), 'overdue'], 'overdue'));
    box.append(section('Today', s.today, (it) => [it.start ? clock(it.start) : 'All day'], 'today', 'Nothing on for today'));
    box.append(section('Tomorrow', s.tomorrow, (it) => [it.start ? clock(it.start) : 'All day'], 'tomorrow', 'Nothing on for tomorrow'));
    const wk = (it) => { const [y, m, d] = it.date.split('-').map(Number); const day = new Date(y, m - 1, d).toLocaleDateString([], { weekday: 'short', day: 'numeric' }); return [it.start ? day + ' ' + clock(it.start) : day]; };
    box.append(section('This week', s.week || [], wk, 'week', 'Nothing else this week'));
  }
  const h = $('hidden');
  h.textContent = '';
  if (s.hidden) {
    h.append(s.hidden + (s.hidden === 1 ? ' removed thing. ' : ' removed things. '));
    const a = el('a', '', 'Bring them back');
    a.href = '#';
    a.addEventListener('click', (e) => { e.preventDefault(); window.todo.unhideAll(); });
    h.append(a);
  }
  $('lead').value = String(s.leadMin || 30);
}

function colPicker(src, tab) {
  const grid = el('div', 'cols');
  for (const [field, label] of FIELDS) {
    const sel = el('select');
    sel.append(new Option(field === 'date' || field === 'title' ? '(pick a column)' : '(none)', '-1'));
    tab.headers.forEach((h, i) => sel.append(new Option(h, String(i))));
    sel.value = String(tab.cols[field]);
    sel.addEventListener('change', () => {
      const cols = { ...tab.cols, [field]: +sel.value };
      window.todo.setCols(src.id, tab.name, cols);
    });
    grid.append(el('span', '', label), sel);
  }
  return grid;
}

// keep open column pickers open while the list refreshes
const openTabs = new Set();
function renderSources(s) {
  const box = $('sources');
  box.textContent = '';
  if (!s.sources.some((x) => x.kind === 'calendar')) {
    // calendar events join the same list, so make it easy to add one
    const card = el('div', 'src-card cal-hint');
    card.append(el('div', 'name', '📅 Add your Google Calendar too'),
      el('div', 'status', 'Its events then show in the same list as your sheets, marked 📅. In Google Calendar: Settings › your calendar › Integrate calendar › copy "Secret address in iCal format", then paste it below.'));
    const b = el('button', '', 'Open Google Calendar settings');
    b.addEventListener('click', () => window.todo.help('calendar'));
    card.append(b);
    box.append(card);
  }
  if (!s.sources.length) { box.append(el('p', 'hint', 'No links yet.')); return; }
  for (const src of s.sources) {
    const card = el('div', 'src-card');
    const top = el('div', 'src-top');
    top.append(el('span', '', KIND[src.kind] || '🔗'), el('span', 'name', src.name));
    const rm = el('button', 'rm', 'Remove');
    rm.addEventListener('click', () => window.todo.remove(src.id));
    top.append(rm);
    card.append(top);
    const st = src.error ? el('div', 'status err', '⚠ ' + src.error)
      : src.loading ? el('div', 'status', 'Reading…')
      : el('div', 'status ok', '✓ ' + src.count + (src.count === 1 ? ' thing' : ' things') + ' for today and tomorrow · updated ' + ago(src.updatedAt) + (src.kind === 'file' ? ' · ' + src.where : ''));
    card.append(st);
    if (src.kind !== 'calendar') {
      for (const tab of src.tabs) {
        const t = el('details', 'tab');
        const id = src.id + '|' + tab.name;
        t.open = openTabs.has(id) || (!tab.sure && !tab.chosen) || tab.cols.date < 0;
        t.addEventListener('toggle', () => { t.open ? openTabs.add(id) : openTabs.delete(id); });
        const sum = el('summary');
        sum.append(el('span', 'tname', 'Tab "' + tab.name + '"'));
        const used = tab.cols.date >= 0 && tab.cols.title >= 0
          ? ': dates from "' + tab.headers[tab.cols.date] + '", names from "' + tab.headers[tab.cols.title] + '"'
          : ': no dates found';
        sum.append(document.createTextNode(used + ' '));
        if (tab.cols.date >= 0 && !tab.sure && !tab.chosen) sum.append(el('span', 'warn', 'Is this right?'));
        t.append(sum, colPicker(src, tab));
        if (tab.chosen) {
          const reset = el('a', '', 'Let the pet guess again');
          reset.href = '#';
          reset.addEventListener('click', (e) => { e.preventDefault(); window.todo.setCols(src.id, tab.name, null); });
          t.append(reset);
        }
        card.append(t);
      }
    }
    box.append(card);
  }
}

const ago = (ms) => { const m = Math.round((Date.now() - ms) / 60000); return m < 1 ? 'just now' : m === 1 ? '1 min ago' : m < 60 ? m + ' min ago' : Math.round(m / 60) + ' h ago'; };
let refreshing = false;
function renderUpdated(s) {
  const times = s.sources.map((x) => x.updatedAt).filter(Boolean);
  $('updated').textContent = refreshing || s.refreshing ? 'Reading your sheets…' : times.length ? 'Updated ' + ago(Math.min(...times)) + '. Excel files on this computer update as soon as you save; links every 2 minutes.' : '';
  $('refresh').disabled = refreshing || s.refreshing;
  $('refresh').style.display = s.sources.length ? '' : 'none';
}
let last = null;
function render(s) { if (!s) return; last = s; renderLists(s); renderSources(s); renderUpdated(s); }
$('refresh').addEventListener('click', async () => {
  refreshing = true;
  if (last) renderUpdated(last);
  try { await window.todo.refresh(); } finally { refreshing = false; window.todo.get().then(render); }
});

function say(text, ok) { const m = $('msg'); m.textContent = text || ''; m.className = 'msg ' + (ok ? 'ok' : 'err'); }

async function busy(btn, fn) {
  btn.disabled = true;
  say('Reading…', true);
  try { const r = await fn(); if (r) say(r.message, r.ok); else say(''); return r; } finally { btn.disabled = false; }
}

$('add-link').addEventListener('click', () => {
  const text = $('link').value.trim();
  if (!text) return say('Paste a link first.', false);
  busy($('add-link'), () => window.todo.addLink(text)).then((r) => { if (r && r.ok) $('link').value = ''; });
});
$('link').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('add-link').click(); });
$('add-file').addEventListener('click', () => busy($('add-file'), () => window.todo.addFile()));
$('lead').addEventListener('change', () => window.todo.setLead(+$('lead').value));
$('help-sheets').addEventListener('click', (e) => { e.preventDefault(); window.todo.help('sheets'); });
$('help-cal').addEventListener('click', (e) => { e.preventDefault(); window.todo.help('calendar'); });

window.todo.onUpdate(render);
window.todo.get().then(render);
// the day changes at midnight, and "past" times change every minute
setInterval(() => window.todo.get().then(render), 60 * 1000);

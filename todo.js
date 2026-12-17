// The to-do list: everything due today and tomorrow, gathered from every Google Calendar, Google
// Sheet and Excel file the person linked. It also decides the reminders:
// - items with a time: `leadMin` minutes before
// - items with only a date: the afternoon before (from 4 PM) and on the morning of the day
// Items can be crossed out (first click) and then hidden (second click) in the to-do window;
// crossed out or hidden items never remind again. Sheet items from the last 14 days that were never
// crossed out carry over to today as overdue.
const fs = require('fs');
const path = require('path');
const { upcomingEvents } = require('./calendar');
const S = require('./sheets');

const LINK_REFRESH_MS = 2 * 60 * 1000;
const FILE_POLL_MS = 5 * 1000;
const CHECK_MS = 30 * 1000;
const OVERDUE_DAYS = 14;
const WEEK_DAYS = 7; // "This week": the days after tomorrow, up to a week from today
const EVENING_HOUR = 16;
const MORNING_HOUR = 6;

const startOfDay = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };

// "Dentist 2pm", "dentist" and "Dentist!" are the same thing
function normTitle(t) {
  return String(t).toLowerCase()
    .replace(/\b\d{1,2}([:.]\d{2})?\s*(am|pm|a\.m\.|p\.m\.)?(?=\s|$|[^\p{L}\p{N}])/giu, ' ')
    .replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}
function sameThing(a, b) {
  if (a.date !== b.date || a.srcId === b.srcId) return false;
  if (a.start && b.start && Math.abs(a.start - b.start) > 60 * 60 * 1000) return false; // different times: two things
  const x = normTitle(a.title), y = normTitle(b.title);
  if (!x || !y) return false;
  if (x === y) return true;
  const [s, l] = x.length < y.length ? [x, y] : [y, x];
  return s.length >= 5 && (' ' + l + ' ').includes(' ' + s + ' ');
}
function mergeSame(items) {
  const out = [];
  for (const it of items) {
    const twin = out.find((o) => sameThing(o, it));
    if (!twin) { out.push({ ...it, keys: [it.key], srcIds: [it.srcId], sources: [{ kind: it.kind, name: it.source }] }); continue; }
    twin.keys.push(it.key);
    twin.srcIds.push(it.srcId);
    twin.sources.push({ kind: it.kind, name: it.source });
    // keep the version with a time, and the shorter name ("Dentist" over "Dentist 2pm")
    if (!twin.start && it.start) Object.assign(twin, { start: it.start, allDay: false });
    if (normTitle(it.title).length && it.title.length < twin.title.length) twin.title = it.title;
    if (!twin.location && it.location) twin.location = it.location;
    twin.overdue = twin.overdue && it.overdue;
    twin.repeats = twin.repeats || it.repeats;
  }
  for (const o of out) o.source = o.sources.map((s) => s.name).join(' + ');
  return out;
}

class TodoHub {
  // settings: the app's settings object (calendarUrls, todoSources, todoMarks, todoReminded, calendarLeadMin)
  // fetchLink(url) -> Promise<{ buffer, filename }>; fetchText(url) -> Promise<string>
  // onChange(); onRemind({ app, title, body, ttl }); onError(text); isAway() -> bool
  constructor({ settings, save, fetchLink, fetchText, onChange = () => {}, onRemind = () => {}, onError = () => {}, isAway = () => false }) {
    Object.assign(this, { settings, save, fetchLink, fetchText, onChange, onRemind, onError, isAway });
    settings.todoSources = settings.todoSources || [];
    settings.todoMarks = settings.todoMarks || {};
    settings.todoReminded = settings.todoReminded || {};
    this.cache = new Map(); // source id -> { tabs, text, error, loading, mtime, name }
    this.timers = [];
  }

  // every source, calendars included, as { id, kind, url?, path?, name, cols? }
  sources() {
    const cals = (this.settings.calendarUrls || []).map((url, i) => ({ id: 'cal:' + url, kind: 'calendar', url, name: 'Google Calendar' + (i ? ' ' + (i + 1) : '') }));
    return [...cals, ...this.settings.todoSources];
  }

  start() {
    this.stop();
    this.firstLoad = this.refreshAll();
    this.timers.push(setInterval(() => this.refreshAll({ linksOnly: true }), LINK_REFRESH_MS));
    this.timers.push(setInterval(() => this.pollFiles(), FILE_POLL_MS));
    this.timers.push(setInterval(() => this.check(), CHECK_MS));
  }
  stop() { this.timers.forEach(clearInterval); this.timers = []; }

  async refreshAll({ linksOnly = false } = {}) {
    const all = this.sources().filter((s) => !linksOnly || s.kind !== 'file');
    await Promise.all(all.map((s) => this.refresh(s)));
    this.onChange();
    this.check();
  }

  async refresh(src) {
    const c = this.cache.get(src.id) || {};
    this.cache.set(src.id, c);
    try {
      if (src.kind === 'calendar') {
        const text = await this.fetchText(src.url);
        if (!/BEGIN:VCALENDAR/i.test(text)) throw new Error('That link is not a calendar');
        c.text = text;
      } else if (src.kind === 'file') {
        // Excel can still be writing the file when we notice the change, so try again once.
        // The time stamp is only remembered after a good read, so a failed read is retried.
        const read = async () => { const m = fs.statSync(src.path).mtimeMs; return { m, tabs: await S.parseFile(fs.readFileSync(src.path), src.path) }; };
        let r;
        try { r = await read(); } catch (e) { if (e.code === 'ENOENT') throw e; await new Promise((ok) => setTimeout(ok, 2000)); r = await read(); }
        c.tabs = r.tabs;
        c.mtime = r.m;
      } else {
        const { buffer } = await this.fetchLink(src.url, src.kind);
        c.tabs = await S.parseFile(buffer, src.url);
      }
      if (c.error) this.onError('');
      c.error = '';
      c.updatedAt = Date.now();
    } catch (e) {
      const msg = e.code === 'ENOENT' ? 'The file was moved or deleted' : e.code === 'EBUSY' ? 'The file is busy, trying again soon' : (e.message || String(e));
      if (msg !== c.error) this.onError(src.name + ': ' + msg);
      c.error = msg; // keep the last good copy
    }
  }

  // the "Refresh now" button: read every link and file again straight away
  async refreshNow() {
    if (this.refreshing) return this.refreshing;
    this.refreshing = this.refreshAll().finally(() => { this.refreshing = null; });
    return this.refreshing;
  }
  // when the list is looked at, bring it up to date if it's more than a minute old
  freshen(maxAgeMs = 60 * 1000) {
    const stale = this.sources().some((s) => { const c = this.cache.get(s.id); return !c || !c.updatedAt || Date.now() - c.updatedAt > maxAgeMs; });
    if (stale) this.refreshNow();
  }

  async pollFiles() {
    if (this.polling) return;
    this.polling = true;
    try { await this.pollFilesOnce(); } finally { this.polling = false; }
  }
  async pollFilesOnce() {
    let changed = false;
    for (const src of this.settings.todoSources.filter((s) => s.kind === 'file')) {
      let m = 0;
      try { m = fs.statSync(src.path).mtimeMs; } catch { m = -1; }
      const c = this.cache.get(src.id);
      if (!c || c.mtime !== m) { await this.refresh(src); changed = true; }
    }
    if (changed) { this.onChange(); this.check(); }
  }

  // the columns used for one tab: the person's choice if they made one, otherwise the guess
  columns(src, tab) {
    const guess = S.detectColumns(tab, new Date().getFullYear());
    const o = src.cols && src.cols[tab.name];
    if (!o) return guess;
    return { ...guess, ...o, sure: true, headers: guess.headers };
  }

  // all items between OVERDUE_DAYS ago and a week from today, with their marks. The same thing in
  // a calendar and a sheet (same day, same name) becomes one item that lists both sources.
  items(now = new Date()) {
    const today = startOfDay(now);
    const weekEnd = addDays(today, WEEK_DAYS);
    const out = [];
    for (const src of this.sources()) {
      const c = this.cache.get(src.id);
      if (!c) continue;
      try {
        if (src.kind === 'calendar' && c.text) {
          for (const ev of upcomingEvents(c.text, today, new Date(+addDays(weekEnd, 1) - 1), { allDay: true })) {
            out.push({ key: 'cal|' + ev.key, title: ev.title, date: ev.date || S.dayKey(ev.start), start: ev.start, allDay: !ev.start, source: 'Calendar', kind: 'calendar', srcId: src.id, location: ev.location, overdue: false });
          }
        } else if (c.tabs) {
          for (const tab of c.tabs) {
            const cols = this.columns(src, tab);
            const found = S.itemsFromTab(tab, cols, { from: addDays(today, -OVERDUE_DAYS), to: weekEnd, today, prefix: src.id + '|' + tab.name, source: c.tabs.length > 1 ? src.name + ' · ' + tab.name : src.name });
            out.push(...found.map((it) => ({ ...it, kind: src.kind === 'gsheet' ? 'gsheet' : 'excel', srcId: src.id })));
          }
        }
      } catch (e) { console.error('[todo]', src.name, e); }
    }
    const seen = new Set();
    const marks = this.settings.todoMarks;
    return mergeSame(out.filter((it) => !seen.has(it.key) && seen.add(it.key))).map((it) => {
      const m = it.keys.map((k) => marks[k] && marks[k].s).find(Boolean) || null;
      return { ...it, mark: m };
    });
  }

  // { overdue, today, tomorrow, hidden, sources } for the windows; Dates become numbers
  snapshot(now = new Date()) {
    const todayKey = S.dayKey(now), tomorrowKey = S.dayKey(addDays(now, 1));
    const all = this.items(now);
    // by day; within a day, things with a time come first (earliest first), then the all-day ones
    const sort = (a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0) || ((a.start ? 0 : 1) - (b.start ? 0 : 1)) || ((a.start ? +a.start : 0) - (b.start ? +b.start : 0)) || a.title.localeCompare(b.title);
    const plain = (it) => ({ ...it, start: it.start ? +it.start : null, past: !!(it.start && it.start < now) });
    const visible = all.filter((it) => it.mark !== 'hidden');
    const pick = (f) => visible.filter(f).sort(sort).map(plain);
    return {
      now: +now,
      overdue: pick((it) => it.overdue && it.date < todayKey),
      today: pick((it) => it.date === todayKey),
      tomorrow: pick((it) => it.date === tomorrowKey),
      week: pick((it) => it.date > tomorrowKey),
      hidden: all.filter((it) => it.mark === 'hidden' && it.date >= S.dayKey(addDays(now, -OVERDUE_DAYS))).length,
      leadMin: this.settings.calendarLeadMin,
      refreshing: !!this.refreshing,
      sources: this.sources().map((src) => {
        const c = this.cache.get(src.id) || { loading: true };
        const tabs = (c.tabs || []).map((tab) => {
          const cols = this.columns(src, tab);
          return { name: tab.name, headers: cols.headers, cols: { date: cols.date, title: cols.title, time: cols.time, status: cols.status, repeat: cols.repeat }, sure: cols.sure, chosen: !!(src.cols && src.cols[tab.name]) };
        });
        const count = all.filter((it) => it.srcIds.includes(src.id) && it.date <= tomorrowKey).length;
        return { id: src.id, kind: src.kind, name: src.name, where: src.path || src.url, error: c.error || '', updatedAt: c.updatedAt || 0, loading: !c.tabs && !c.text && !c.error, tabs, count, unsure: tabs.some((t) => !t.sure && t.cols.date >= 0) };
      }),
    };
  }

  // first click crosses out, second hides; on a hidden item it brings it back
  mark(key) {
    const m = this.settings.todoMarks;
    const it = this.items().find((x) => x.key === key || x.keys.includes(key));
    const date = it ? it.date : S.dayKey(new Date());
    const keys = it ? it.keys : [key];
    const cur = it ? it.mark : (m[key] ? m[key].s : null);
    // a merged item is crossed out (or removed) everywhere it came from
    for (const k of keys) {
      if (!cur) m[k] = { s: 'crossed', d: date };
      else if (cur === 'crossed') m[k] = { s: 'hidden', d: date };
      else delete m[k];
    }
    this.prune();
    this.save();
    this.onChange();
  }
  unhideAll() {
    const m = this.settings.todoMarks;
    for (const k of Object.keys(m)) if (m[k].s === 'hidden') delete m[k];
    this.save();
    this.onChange();
  }

  prune(now = new Date()) {
    const old = S.dayKey(addDays(now, -(OVERDUE_DAYS + 7)));
    for (const [k, v] of Object.entries(this.settings.todoMarks)) if (v.d < old) delete this.settings.todoMarks[k];
    const r = this.settings.todoReminded;
    const recent = S.dayKey(addDays(now, -3));
    for (const [k, v] of Object.entries(r)) if (v < recent) delete r[k];
  }

  check(now = new Date()) {
    const r = this.settings.todoReminded;
    const todayKey = S.dayKey(now), tomorrowKey = S.dayKey(addDays(now, 1));
    const items = this.items(now).filter((it) => !it.mark);
    const lead = (this.settings.calendarLeadMin || 30) * 60000;
    let changed = false;
    const clock = (d) => d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    for (const it of items) {
      if (!it.start) continue;
      const left = it.start - now;
      const k = 'soon|' + it.key;
      if (left <= 0 || left > lead || r[k]) continue;
      r[k] = todayKey; changed = true;
      const mins = Math.max(1, Math.round(left / 60000));
      const icon = it.source === 'Calendar' ? '📅' : '⏰';
      this.onRemind({ app: icon + ' In ' + mins + ' min', title: it.title, body: 'at ' + clock(it.start) + (it.location ? ' · ' + it.location : it.source !== 'Calendar' ? ' · ' + it.source : ''), ttl: 5 * 60 * 1000, start: +it.start });
    }
    // date-only items: never while you're away, so you see them when you're back
    if (!this.isAway()) {
      const group = (list, prefix, label) => {
        const fresh = list.filter((it) => !r[prefix + it.key]);
        if (!fresh.length) return;
        fresh.forEach((it) => { r[prefix + it.key] = todayKey; });
        changed = true;
        const one = fresh.length === 1;
        this.onRemind({
          app: '📌 ' + label,
          title: one ? fresh[0].title : fresh.length + ' things ' + label.toLowerCase(),
          body: one ? fresh[0].source : fresh.slice(0, 3).map((it) => it.title).join(', ') + (fresh.length > 3 ? '…' : ''),
          ttl: 60 * 1000,
        });
      };
      if (now.getHours() >= MORNING_HOUR) group(items.filter((it) => it.allDay && it.date === todayKey), 'day|', 'Today');
      if (now.getHours() >= EVENING_HOUR) group(items.filter((it) => it.allDay && it.date === tomorrowKey), 'eve|', 'Tomorrow');
    }
    if (changed) { this.prune(now); this.save(); }
  }
}

module.exports = { TodoHub };

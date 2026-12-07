// Google Calendar (or any iCal feed) reminders.
// Reads the calendar's "secret address in iCal format" every few minutes, works out the events
// coming up (recurring ones included), and calls onSoon once for each event that starts within
// `leadMin` minutes. Nothing is sent anywhere except the request to your own calendar link.
const ICAL = require('ical.js');

const REFRESH_MS = 5 * 60 * 1000;
const CHECK_MS = 30 * 1000;
const LOOKAHEAD_MS = 36 * 60 * 60 * 1000;

function normalizeUrl(s) {
  s = String(s || '').trim();
  if (/^webcals?:\/\//i.test(s)) s = s.replace(/^webcals?:\/\//i, 'https://');
  try {
    const u = new URL(s);
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
    return u.toString();
  } catch { return null; }
}

// every timed event that starts between `from` and `to` (Dates), as { key, title, start, location }
function upcomingEvents(icsText, from, to) {
  const root = new ICAL.Component(ICAL.parse(icsText));
  for (const tz of root.getAllSubcomponents('vtimezone')) {
    try { ICAL.TimezoneService.register(tz); } catch {}
  }
  // the calendar owner's address (Google puts it in X-WR-CALNAME for your main calendar)
  const owner = String(root.getFirstPropertyValue('x-wr-calname') || '').toLowerCase();

  const masters = new Map();
  const exceptions = [];
  for (const vevent of root.getAllSubcomponents('vevent')) {
    const ev = new ICAL.Event(vevent);
    if (vevent.hasProperty('recurrence-id')) exceptions.push(ev);
    else masters.set(ev.uid, ev);
  }
  for (const ex of exceptions) {
    const m = masters.get(ex.uid);
    if (m) m.relateException(ex);
    else masters.set(ex.uid + '#' + ex.recurrenceId, ex); // a moved single instance on its own
  }

  const declined = (comp) => owner.includes('@') && comp.getAllProperties('attendee').some((a) =>
    String(a.getFirstValue()).toLowerCase() === 'mailto:' + owner && String(a.getParameter('partstat')).toUpperCase() === 'DECLINED');
  const skip = (comp, start) => !start || start.isDate || String(comp.getFirstPropertyValue('status')).toUpperCase() === 'CANCELLED' || declined(comp);

  const out = [];
  const add = (ev, start) => {
    const at = start.toJSDate();
    if (at < from || at > to) return;
    out.push({ key: ev.uid + '@' + at.toISOString(), title: ev.summary || '(No title)', start: at, location: ev.location || '' });
  };
  for (const ev of masters.values()) {
    if (!ev.isRecurring()) {
      if (!skip(ev.component, ev.startDate)) add(ev, ev.startDate);
      continue;
    }
    const it = ev.iterator();
    for (let next, n = 0; (next = it.next()) && n < 50000; n++) {
      // a day of slack either side, so instances moved into the window are still found
      if (next.toJSDate() > +to + 864e5) break;
      if (next.toJSDate() < from - 864e5) continue;
      const d = ev.getOccurrenceDetails(next);
      if (skip(d.item.component, d.startDate)) continue;
      add(d.item, d.startDate);
    }
  }
  return out.sort((a, b) => a.start - b.start);
}

class CalendarWatcher {
  // fetchText(url) -> Promise<string>; onSoon(event, minutesLeft); onStatus({ ok, error, next })
  constructor({ urls, fetchText, onSoon, onStatus = () => {}, leadMin = 30 }) {
    this.urls = urls;
    this.fetchText = fetchText;
    this.onSoon = onSoon;
    this.onStatus = onStatus;
    this.leadMin = leadMin;
    this.events = [];
    this.announced = new Set();
    this.timers = [];
    this.status = { ok: false, error: '', next: null };
  }

  start() {
    this.stop();
    this.refresh();
    this.timers.push(setInterval(() => this.refresh(), REFRESH_MS));
    this.timers.push(setInterval(() => this.check(), CHECK_MS));
  }

  stop() { this.timers.forEach(clearInterval); this.timers = []; }

  async refresh() {
    const now = new Date();
    const from = new Date(now - 60 * 60 * 1000);
    const to = new Date(+now + LOOKAHEAD_MS);
    const all = [];
    let error = '';
    for (const url of this.urls) {
      try {
        const text = await this.fetchText(url);
        if (!/BEGIN:VCALENDAR/i.test(text)) throw new Error('That link is not a calendar');
        all.push(...upcomingEvents(text, from, to));
      } catch (e) { error = e.message || String(e); }
    }
    if (all.length || !error) this.events = all.sort((a, b) => a.start - b.start);
    this.status = { ok: !error, error, next: null };
    this.check();
  }

  check(now = new Date()) {
    const lead = this.leadMin * 60 * 1000;
    for (const ev of this.events) {
      const left = ev.start - now;
      if (left <= 0 || left > lead || this.announced.has(ev.key)) continue;
      this.announced.add(ev.key);
      this.onSoon(ev, Math.max(1, Math.round(left / 60000)));
    }
    // forget old reminders so the set doesn't grow forever
    if (this.announced.size > 500) this.announced = new Set([...this.announced].slice(-200));
    this.status.next = this.events.find((e) => e.start > now) || null;
    this.onStatus(this.status);
  }
}

module.exports = { CalendarWatcher, upcomingEvents, normalizeUrl };

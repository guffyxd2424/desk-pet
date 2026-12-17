// The focus timer: one countdown at a time, kept in the main process so the menu, the shortcut and
// the pet all see the same clock. No breaks or rounds: pick how many minutes, and it counts down.
// Phases: idle (no timer) and focus.
const DEFAULTS = { focus: 25, dnd: true };
const CHOICES = [15, 25, 30, 45, 60, 90];
const MIN = 60 * 1000;

const pad = (n) => String(n).padStart(2, '0');
const dayKey = (d) => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };

class Pomodoro {
  // settings.pomo holds the last length and the reminder setting, settings.pomoDays the count per day
  // onChange(status) after every change; onEvent(name, status) for start, focus-end, stop
  constructor({ settings, save = () => {}, onChange = () => {}, onEvent = () => {}, now = () => Date.now() }) {
    Object.assign(this, { settings, save, onChange, onEvent, now });
    const old = settings.pomo || {};
    settings.pomo = { focus: old.focus || DEFAULTS.focus, dnd: old.dnd !== undefined ? old.dnd : DEFAULTS.dnd };
    settings.pomoDays = settings.pomoDays || {};
    this.phase = 'idle';
    this.endsAt = 0;
    this.pausedLeft = 0;    // ms left while paused, 0 when running
    this.total = 0;
    this.task = null;       // { key, title } of the to-do being worked on
    this.timer = setInterval(() => this.tick(), 1000);
  }
  get cfg() { return this.settings.pomo; }
  stopTicking() { clearInterval(this.timer); }

  get running() { return this.phase === 'focus'; }
  get focusing() { return this.running && !this.pausedLeft; }
  get paused() { return this.running && this.pausedLeft > 0; }
  left() { return this.pausedLeft || Math.max(0, this.endsAt - this.now()); }

  status() {
    return { phase: this.phase, endsAt: this.endsAt, left: this.running ? this.left() : 0, total: this.total, paused: this.paused, task: this.task, today: this.todayCount(), streak: this.streak() };
  }

  // start a countdown; mins defaults to the last length used, a to-do is optional
  start({ mins, task } = {}) {
    const m = Math.round(+mins);
    if (m >= 1 && m <= 180) { this.cfg.focus = m; this.save(); }
    this.task = task || null;
    this.phase = 'focus';
    this.total = this.cfg.focus * MIN;
    this.endsAt = this.now() + this.total;
    this.pausedLeft = 0;
    this.onEvent('start', this.status());
    this.onChange(this.status());
  }
  pause() {
    if (!this.running || this.paused) return;
    this.pausedLeft = Math.max(1000, this.endsAt - this.now());
    this.onChange(this.status());
  }
  resume() {
    if (!this.paused) return;
    this.endsAt = this.now() + this.pausedLeft;
    this.pausedLeft = 0;
    this.onChange(this.status());
  }
  // the shortcut and the ring: start, pause or resume, whichever fits
  toggle() {
    if (!this.running) return this.start();
    return this.paused ? this.resume() : this.pause();
  }
  reset() { this.phase = 'idle'; this.endsAt = 0; this.pausedLeft = 0; this.total = 0; }
  stop() {
    if (!this.running) return;
    this.reset(); this.task = null;
    this.onEvent('stop', this.status());
    this.onChange(this.status());
  }
  tick() {
    if (!this.running || this.paused || this.now() < this.endsAt) return;
    const task = this.task, total = this.total;
    this.addTomato();
    this.reset(); this.task = null;
    this.onEvent('focus-end', { ...this.status(), task, total });
    this.onChange(this.status());
  }
  setDnd(on) { this.cfg.dnd = !!on; this.save(); this.onChange(this.status()); }

  // ---- tomatoes ----
  addTomato() {
    const d = this.settings.pomoDays;
    const k = dayKey(new Date(this.now()));
    d[k] = (d[k] || 0) + 1;
    const old = dayKey(addDays(new Date(this.now()), -400));
    for (const key of Object.keys(d)) if (key < old) delete d[key];
    this.save();
  }
  todayCount() { return this.settings.pomoDays[dayKey(new Date(this.now()))] || 0; }
  // days in a row with at least one, counting today if it has one, otherwise up to yesterday
  streak() {
    const d = this.settings.pomoDays;
    let day = new Date(this.now());
    if (!d[dayKey(day)]) day = addDays(day, -1);
    let n = 0;
    while (d[dayKey(day)]) { n++; day = addDays(day, -1); }
    return n;
  }
}

module.exports = { Pomodoro, CHOICES, DEFAULTS, dayKey };

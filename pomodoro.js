// The Pomodoro timer: focus rounds and breaks, kept in the main process so the menu, the shortcut and
// the pet all see the same clock. Classic lengths are 25 min focus, 5 min break, and a 15 min break
// after every 4th round; each length can be changed in the menu.
// Phases: idle (no timer), focus, short, long (breaks), ready (a break ended, waiting for you).
const DEFAULTS = { focus: 25, short: 5, long: 15, rounds: 4, dnd: true };
const PRESETS = [
  ['classic', 'Classic (25 / 5, 15 after 4)', { focus: 25, short: 5, long: 15, rounds: 4 }],
  ['short', 'Short (15 / 3, 10 after 4)', { focus: 15, short: 3, long: 10, rounds: 4 }],
  ['long', 'Long (50 / 10, 20 after 3)', { focus: 50, short: 10, long: 20, rounds: 3 }],
];
const CHOICES = { focus: [10, 15, 20, 25, 30, 40, 45, 50, 60, 90], short: [3, 5, 7, 10, 15], long: [10, 15, 20, 25, 30], rounds: [2, 3, 4, 5, 6] };
const MIN = 60 * 1000;

const pad = (n) => String(n).padStart(2, '0');
const dayKey = (d) => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };

class Pomodoro {
  // settings.pomo holds the lengths and settings.pomoDays the tomato count per day
  // onChange(status) after every change; onEvent(name, status) for focus-end, break-end, start, stop
  constructor({ settings, save = () => {}, onChange = () => {}, onEvent = () => {}, now = () => Date.now() }) {
    Object.assign(this, { settings, save, onChange, onEvent, now });
    settings.pomo = { ...DEFAULTS, ...(settings.pomo || {}) };
    settings.pomoDays = settings.pomoDays || {};
    this.phase = 'idle';
    this.endsAt = 0;
    this.pausedLeft = 0;    // ms left while paused, 0 when running
    this.total = 0;
    this.round = 1;         // which focus round of the set (1..rounds)
    this.task = null;       // { key, title } of the to-do being worked on
    this.timer = setInterval(() => this.tick(), 1000);
  }
  get cfg() { return this.settings.pomo; }
  stopTicking() { clearInterval(this.timer); }

  get running() { return this.phase === 'focus' || this.phase === 'short' || this.phase === 'long'; }
  get focusing() { return this.phase === 'focus' && !this.pausedLeft; }
  get paused() { return this.running && this.pausedLeft > 0; }
  left() { return this.pausedLeft || Math.max(0, this.endsAt - this.now()); }

  status() {
    return {
      phase: this.phase, endsAt: this.endsAt, left: this.running ? this.left() : 0, total: this.total,
      paused: this.paused, round: this.round, rounds: this.cfg.rounds, task: this.task,
      today: this.todayCount(), streak: this.streak(),
    };
  }

  begin(phase, mins) {
    this.phase = phase;
    this.total = mins * MIN;
    this.endsAt = this.now() + this.total;
    this.pausedLeft = 0;
  }
  // start a focus round (from idle, ready, or to restart one); a task is optional
  start(task) {
    if (task !== undefined) this.task = task || null;
    if (this.phase === 'idle') this.round = 1;
    this.begin('focus', this.cfg.focus);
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
  // the shortcut: start, pause or resume, whichever fits
  toggle() {
    if (this.phase === 'idle' || this.phase === 'ready') return this.start();
    return this.paused ? this.resume() : this.pause();
  }
  // focus → its break (no tomato for a skipped round); break → ready for the next round
  skip() {
    if (this.phase === 'focus') this.toBreak(false);
    else if (this.phase === 'short' || this.phase === 'long') this.toReady();
  }
  stop() {
    if (this.phase === 'idle') return;
    this.phase = 'idle'; this.endsAt = 0; this.pausedLeft = 0; this.total = 0; this.round = 1; this.task = null;
    this.onEvent('stop', this.status());
    this.onChange(this.status());
  }

  toBreak(counted) {
    const task = this.task;
    if (counted) this.addTomato();
    const long = this.round >= this.cfg.rounds;
    this.begin(long ? 'long' : 'short', long ? this.cfg.long : this.cfg.short);
    this.onEvent(counted ? 'focus-end' : 'focus-skip', { ...this.status(), task });
    this.onChange(this.status());
  }
  toReady() {
    const wasLong = this.phase === 'long';
    this.round = wasLong ? 1 : this.round + 1;
    this.phase = 'ready'; this.endsAt = 0; this.pausedLeft = 0; this.total = 0;
    this.onEvent('break-end', this.status());
    this.onChange(this.status());
  }
  tick() {
    if (!this.running || this.paused || this.now() < this.endsAt) return;
    if (this.phase === 'focus') this.toBreak(true);
    else this.toReady();
  }

  setLengths(patch) {
    for (const k of ['focus', 'short', 'long', 'rounds']) {
      const v = Math.round(+patch[k]);
      if (patch[k] != null && v >= 1 && v <= 180) this.cfg[k] = v;
    }
    if (typeof patch.dnd === 'boolean') this.cfg.dnd = patch.dnd;
    this.save();
    this.onChange(this.status());
  }
  preset() {
    const c = this.cfg;
    const p = PRESETS.find(([, , v]) => v.focus === c.focus && v.short === c.short && v.long === c.long && v.rounds === c.rounds);
    return p ? p[0] : 'custom';
  }

  // ---- tomatoes ----
  addTomato() {
    const d = this.settings.pomoDays;
    const k = dayKey(new Date(this.now()));
    d[k] = (d[k] || 0) + 1;
    // keep about a year
    const old = dayKey(addDays(new Date(this.now()), -400));
    for (const key of Object.keys(d)) if (key < old) delete d[key];
    this.save();
  }
  todayCount() { return this.settings.pomoDays[dayKey(new Date(this.now()))] || 0; }
  // days in a row with at least one tomato, counting today if it has one, otherwise up to yesterday
  streak() {
    const d = this.settings.pomoDays;
    let day = new Date(this.now());
    if (!d[dayKey(day)]) day = addDays(day, -1);
    let n = 0;
    while (d[dayKey(day)]) { n++; day = addDays(day, -1); }
    return n;
  }
}

module.exports = { Pomodoro, PRESETS, CHOICES, DEFAULTS, dayKey };

// The focus timer, kept in the main process so the menu, the shortcut, the ring and the Timer settings
// window all see the same clock. Focus, then a short break, and a long break after every few focus
// rounds. Breaks and the next focus round can start by themselves, or wait for you (the default).
// phase: idle (no timer) | focus | short | long; waiting: that phase is lined up but not started yet.
const DEFAULTS = { focus: 25, short: 5, long: 15, rounds: 4, autoBreak: false, autoFocus: false, dnd: true, sound: 'chimes' };
// the pet's own sound packs, or silent
const SOUNDS = ['chimes', 'squeaks', 'retro', 'bells', 'alien', 'silent'];
const LIMITS = { focus: [1, 180], short: [1, 60], long: [1, 90], rounds: [1, 12] };
const MIN = 60 * 1000;

class Pomodoro {
  // settings.pomo holds the timer settings
  // onChange(status) after every change; onEvent(name, status) for start, focus-end, break-end, stop
  constructor({ settings, save = () => {}, onChange = () => {}, onEvent = () => {}, now = () => Date.now() }) {
    Object.assign(this, { settings, save, onChange, onEvent, now });
    settings.pomo = { ...DEFAULTS, ...(settings.pomo || {}) };
    this.phase = 'idle';
    this.waiting = false;
    this.endsAt = 0;
    this.pausedLeft = 0;    // ms left while paused, 0 when running
    this.total = 0;
    this.done = 0;          // focus rounds finished since the last long break
    this.timer = setInterval(() => this.tick(), 1000);
  }
  get cfg() { return this.settings.pomo; }
  stopTicking() { clearInterval(this.timer); }

  get running() { return this.phase !== 'idle' && !this.waiting; }
  get onBreak() { return this.phase === 'short' || this.phase === 'long'; }
  get focusing() { return this.phase === 'focus' && this.running && !this.pausedLeft; }
  get paused() { return this.running && this.pausedLeft > 0; }
  left() { return this.running ? this.pausedLeft || Math.max(0, this.endsAt - this.now()) : 0; }
  mins(phase = this.phase) { return this.cfg[phase] || this.cfg.focus; }

  status() {
    return {
      phase: this.phase, waiting: this.waiting, endsAt: this.endsAt, left: this.left(), total: this.total,
      paused: this.paused, round: this.done + 1, rounds: this.cfg.rounds, next: this.waiting ? this.mins() : 0,
    };
  }

  // run a phase now
  run(phase) {
    this.phase = phase; this.waiting = false;
    this.total = this.mins(phase) * MIN;
    this.endsAt = this.now() + this.total;
    this.pausedLeft = 0;
  }
  // line a phase up: it runs now if its auto-start is on, otherwise it waits for you
  next(phase, auto) {
    if (auto) return this.run(phase);
    this.phase = phase; this.waiting = true; this.endsAt = 0; this.pausedLeft = 0; this.total = 0;
  }

  // start a focus round, or whatever is lined up
  start() {
    this.run(this.waiting && this.onBreak ? this.phase : 'focus');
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
  // focus → its break (a skipped round earns no tomato); break → the next focus round
  skip() {
    if (this.phase === 'focus' && this.running) this.toBreak();
    else if (this.onBreak) { this.next('focus', this.cfg.autoFocus); }
    else return;
    this.onChange(this.status());
  }
  stop() {
    if (this.phase === 'idle') return;
    this.phase = 'idle'; this.waiting = false; this.endsAt = 0; this.pausedLeft = 0; this.total = 0; this.done = 0;
    this.onEvent('stop', this.status());
    this.onChange(this.status());
  }

  toBreak() {
    this.done++;
    const long = this.done >= this.cfg.rounds;
    if (long) this.done = 0;
    this.next(long ? 'long' : 'short', this.cfg.autoBreak);
  }
  tick() {
    if (!this.running || this.paused || this.now() < this.endsAt) return;
    if (this.phase === 'focus') {
      const total = this.total;
      this.toBreak();
      this.onEvent('focus-end', { ...this.status(), total });
    } else {
      this.next('focus', this.cfg.autoFocus);
      this.onEvent('break-end', this.status());
    }
    this.onChange(this.status());
  }

  // patch from the Timer settings window; bad numbers are ignored
  setSettings(patch = {}) {
    for (const k of Object.keys(LIMITS)) {
      if (patch[k] == null) continue;
      const v = Math.round(+patch[k]);
      if (v >= LIMITS[k][0] && v <= LIMITS[k][1]) this.cfg[k] = v;
    }
    for (const k of ['autoBreak', 'autoFocus', 'dnd']) if (typeof patch[k] === 'boolean') this.cfg[k] = patch[k];
    if (SOUNDS.includes(patch.sound)) this.cfg.sound = patch.sound;
    this.save();
    this.onChange(this.status());
  }
}

module.exports = { Pomodoro, DEFAULTS, LIMITS, SOUNDS };

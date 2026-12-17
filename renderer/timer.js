// Timer settings: focus and break lengths, auto-start, long break interval, holding reminders
const qs = new URLSearchParams(location.search);
document.getElementById('key').textContent = qs.get('platform') === 'darwin' ? '⌘⌥P' : 'Ctrl+Alt+P';
const NUMS = ['focus', 'short', 'long', 'rounds'];
const FLAGS = ['autoBreak', 'autoFocus', 'dnd'];
const el = (id) => document.getElementById(id);
const api = window.timer || { get: async () => ({ focus: 25, short: 5, long: 15, rounds: 4, autoBreak: false, autoFocus: false, dnd: true, status: { phase: 'idle' } }), set: () => {}, onUpdate: () => {} };

let last = null, got = 0;
const mmss = (ms) => { const s = Math.ceil(ms / 1000); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
// the big button: start what's next, or pause and resume; and the time left under the title
function showStatus() {
  const st = (last && last.status) || { phase: 'idle' };
  const idle = !st.phase || st.phase === 'idle';
  const isBreak = st.phase === 'short' || st.phase === 'long';
  const go = el('go');
  go.className = 'go';
  if (idle || st.waiting) {
    go.textContent = isBreak ? '▶ Start ' + (st.phase === 'long' ? 'long break' : 'break') : '▶ Start focus';
    if (isBreak) go.classList.add('break');
  } else {
    go.textContent = st.paused ? '▶ Resume' : '❚❚ Pause';
    if (!st.paused) go.classList.add('pause');
  }
  el('stop').hidden = idle;
  const now = el('now');
  const left = st.paused ? st.left : Math.max(0, (st.left || 0) - (Date.now() - got));
  const what = st.phase === 'focus' ? 'Focusing' : st.phase === 'long' ? 'Long break' : 'On a break';
  now.className = 'now' + (idle || st.waiting ? '' : st.phase === 'focus' ? ' on' : ' break');
  now.textContent = idle ? 'Not running' : st.waiting ? (isBreak ? 'Break is ready when you are' : 'Ready for the next focus round') : what + ' · ' + mmss(left) + (st.paused ? ' (paused)' : ' left');
}
setInterval(showStatus, 500);
el('go').addEventListener('click', () => api.action && api.action('toggle'));
el('stop').addEventListener('click', () => api.action && api.action('stop'));

function show(snap) {
  if (!snap) return;
  last = snap; got = Date.now();
  showStatus();
  for (const k of NUMS) if (document.activeElement !== el(k)) el(k).value = snap[k];
  for (const k of FLAGS) el(k).checked = !!snap[k];
  el('sound').value = snap.sound || 'chimes';
  el('play').disabled = el('sound').value === 'silent';
}
function commit(k) {
  const input = el(k);
  const v = Math.round(+input.value);
  const lo = +input.min, hi = +input.max;
  if (!isFinite(v) || input.value === '') return api.get().then(show);
  input.value = Math.max(lo, Math.min(hi, v));
  api.set({ [k]: +input.value });
}
for (const k of NUMS) {
  el(k).addEventListener('change', () => commit(k));
  el(k).addEventListener('keydown', (e) => { if (e.key === 'Enter') el(k).blur(); });
}
document.querySelectorAll('.stepper button').forEach((b) => b.addEventListener('click', () => {
  const input = el(b.dataset.for);
  input.value = Math.round(+input.value || 0) + +b.dataset.d;
  commit(b.dataset.for);
}));
for (const k of FLAGS) el(k).addEventListener('change', () => api.set({ [k]: el(k).checked }));
el('sound').addEventListener('change', () => { const v = el('sound').value; api.set({ sound: v }); el('play').disabled = v === 'silent'; if (v !== 'silent' && api.preview) api.preview(v); });
el('play').addEventListener('click', () => { const v = el('sound').value; if (v !== 'silent' && api.preview) api.preview(v); });
api.onUpdate(show);
api.get().then(show);

// Timer settings: focus and break lengths, auto-start, long break interval, holding reminders
const qs = new URLSearchParams(location.search);
document.getElementById('key').textContent = qs.get('platform') === 'darwin' ? '⌘⌥P' : 'Ctrl+Alt+P';
const NUMS = ['focus', 'short', 'long', 'rounds'];
const FLAGS = ['autoBreak', 'autoFocus', 'dnd'];
const el = (id) => document.getElementById(id);
const api = window.timer || { get: async () => ({ focus: 25, short: 5, long: 15, rounds: 4, autoBreak: false, autoFocus: false, dnd: true, status: { phase: 'idle' } }), set: () => {}, onUpdate: () => {} };

function show(snap) {
  if (!snap) return;
  for (const k of NUMS) if (document.activeElement !== el(k)) el(k).value = snap[k];
  for (const k of FLAGS) el(k).checked = !!snap[k];
  const st = snap.status || {};
  const now = el('now');
  const what = st.phase === 'focus' ? 'Focusing' : st.phase === 'long' ? 'Long break' : st.phase === 'short' ? 'On a break' : '';
  now.className = 'now' + (st.phase === 'focus' && !st.waiting ? ' on' : st.phase !== 'idle' && !st.waiting ? ' break' : '');
  now.textContent = st.phase === 'idle' || !st.phase ? 'Not running' : st.waiting ? (st.phase === 'focus' ? 'Ready for the next focus round' : 'Break is ready when you are') : what + (st.paused ? ' (paused)' : '');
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
api.onUpdate(show);
api.get().then(show);

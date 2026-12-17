import * as THREE from './vendor/three.module.js';
import { buildCharacter, CHARACTERS } from './characters.js';

// ------------------------------------------------------------------
// Scene
// ------------------------------------------------------------------
const canvas = document.getElementById('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, premultipliedAlpha: false });
renderer.setClearColor(0x000000, 0);
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(26, 300 / 360, 0.1, 100);
camera.position.set(0, 2.5, 9.9);
camera.lookAt(new THREE.Vector3(0, 1.75, 0));

scene.add(new THREE.HemisphereLight(0xfff4ea, 0xc9a089, 1.5));
const key = new THREE.DirectionalLight(0xffe6cf, 2.3); key.position.set(3, 6, 6); scene.add(key);
const fill = new THREE.DirectionalLight(0xd9e6ff, 0.7); fill.position.set(-5, 2, 3); scene.add(fill);
const rim = new THREE.DirectionalLight(0xffffff, 1.2); rim.position.set(-2, 4, -6); scene.add(rim);

const qs = new URLSearchParams(location.search);
let R = null; // current character rig
function useCharacter(id) {
  if (!CHARACTERS.some((c) => c.id === id)) id = 'redpanda';
  if (R && R.id === id) return;
  if (R) { scene.remove(R.root); R.dispose(); }
  R = buildCharacter(id);
  scene.add(R.root);
}
useCharacter(qs.get('char') || 'redpanda');

// ------------------------------------------------------------------
// Bubble / zzz UI
// ------------------------------------------------------------------
const bubble = document.getElementById('bubble');
const bubbleApp = document.getElementById('bubble-app');
const bubbleText = document.getElementById('bubble-text');
const zzz = document.getElementById('zzz');
const bubbleActions = document.getElementById('bubble-actions');

// actions: [{ label, yes, onClick }] shows buttons under the text (and keeps the bubble clickable)
function showBubble({ text = '', app = '', title = '', body = '', kind = '', actions = null }) {
  bubbleText.textContent = '';
  bubbleActions.textContent = '';
  askOpen = false;
  if (actions) {
    askOpen = true;
    for (const a of actions) {
      const b = document.createElement('button');
      b.textContent = a.label;
      if (a.yes) b.className = 'yes';
      b.addEventListener('click', (e) => { e.stopPropagation(); askOpen = false; hideBubble(); a.onClick && a.onClick(); });
      bubbleActions.append(b);
    }
  }
  if (title || body) {
    const t = document.createElement('span'); t.className = 'title'; t.textContent = title;
    const b = document.createElement('span'); b.className = 'body'; b.textContent = (title && body ? ' ' : '') + body;
    bubbleText.append(t, b);
  } else bubbleText.textContent = text;
  bubbleApp.textContent = app;
  bubble.className = 'bubble' + (app ? ' has-app' : '') + (kind ? ' ' + kind : '') + (actions ? ' ask' : '');
}
let askOpen = false;
function hideBubble() { bubble.classList.add('hidden'); askOpen = false; }

// ------------------------------------------------------------------
// Sounds
// ------------------------------------------------------------------
let muted = false;
let volume = 0.5;          // 0..1 from the volume slider; 0.5 is how loud the pet has always been
let soundPack = 'chimes';
let doneSound = qs.get('doneSound') !== '0';   // the "Claude is done" sound, on unless switched off
let actx = null;
// notes are [frequency, start, length, glide-to frequency]
function chime(notes, type = 'sine', vol = 0.08, force = false) {
  if ((muted && !force) || volume <= 0) return;
  try {
    actx = actx || new AudioContext();
    if (actx.state === 'suspended') actx.resume();
    const t0 = actx.currentTime;
    const peak = Math.max(0.0002, vol * volume * 2);
    notes.forEach(([f, dt, dur = 0.25, f2]) => {
      const o = actx.createOscillator(), g = actx.createGain();
      o.type = type; o.frequency.setValueAtTime(f, t0 + dt);
      if (f2) o.frequency.exponentialRampToValueAtTime(f2, t0 + dt + dur * 0.6);
      g.gain.setValueAtTime(0, t0 + dt);
      g.gain.linearRampToValueAtTime(peak, t0 + dt + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dt + dur);
      o.connect(g).connect(actx.destination);
      o.start(t0 + dt); o.stop(t0 + dt + dur + 0.05);
    });
  } catch {}
}
// sound packs: the same for every character. "done" plays once when Claude finishes (it can be switched off on its own).
const PACKS = {
  chimes: {
    asking: [[[880, 0], [1175, 0.14, 0.4]], 'triangle', 0.09],
    notify: [[[1318, 0, 0.18], [1568, 0.09, 0.3]], 'sine', 0.07],
    oops: [[[523, 0, 0.18], [415, 0.12, 0.3]], 'triangle', 0.05],
    done: [[[784, 0, 0.2], [988, 0.11, 0.2], [1319, 0.22, 0.45]], 'sine', 0.07],
  },
  squeaks: {
    asking: [[[1100, 0, 0.13, 1700], [1300, 0.16, 0.18, 2100]], 'sine', 0.08],
    notify: [[[1400, 0, 0.12, 2000], [1700, 0.1, 0.12, 2400]], 'sine', 0.065],
    oops: [[[1000, 0, 0.32, 520]], 'sine', 0.07],
    done: [[[900, 0, 0.1, 1500], [1200, 0.12, 0.1, 1900], [1500, 0.24, 0.2, 2600]], 'sine', 0.065],
  },
  retro: {
    asking: [[[659, 0, 0.08], [880, 0.08, 0.08], [1319, 0.16, 0.22]], 'square', 0.03],
    notify: [[[1047, 0, 0.07], [1568, 0.07, 0.16]], 'square', 0.025],
    oops: [[[392, 0, 0.11], [330, 0.11, 0.11], [262, 0.22, 0.26]], 'square', 0.028],
    done: [[[523, 0, 0.07], [659, 0.07, 0.07], [784, 0.14, 0.07], [1047, 0.21, 0.24]], 'square', 0.025],
  },
  // lp's alien voice: short clips cut from a Pixabay sound (Pixabay Content License)
  alien: { files: { asking: 'sounds/alien-asking.mp3', notify: 'sounds/alien-notify.mp3', oops: 'sounds/alien-oops.mp3', done: 'sounds/alien-done.mp3' } },
  bells: {
    asking: [[[523, 0, 1.0], [784, 0.2, 1.3]], 'sine', 0.085],
    notify: [[[659, 0, 0.9], [988, 0.14, 1.1]], 'sine', 0.07],
    oops: [[[440, 0, 0.8], [349, 0.22, 1.0]], 'sine', 0.065],
    done: [[[523, 0, 0.9], [659, 0.16, 1.0], [784, 0.32, 1.3]], 'sine', 0.06],
  },
};
function playClip(src, force) {
  if ((muted && !force) || volume <= 0) return;
  try { const a = new Audio(src); a.volume = Math.min(1, volume); a.play().catch(() => {}); } catch {}
}
function playSound(moment, pack = soundPack, force = false) {
  const p = PACKS[pack] || PACKS.chimes;
  if (p.files) return p.files[moment] && playClip(p.files[moment], force);
  const s = p[moment];
  if (s) chime(s[0], s[1], s[2], force);
}
function setSound(msg) {
  if (msg.pack && PACKS[msg.pack]) soundPack = msg.pack;
  if (typeof msg.volume === 'number') volume = Math.max(0, Math.min(1, msg.volume));
  if (typeof msg.doneSound === 'boolean') doneSound = msg.doneSound;
}
// the Pomodoro timer's own kitchen-timer dings, the same for every sound pack
const POMO_SOUNDS = {
  focusEnd: [[[1568, 0, 0.5], [1568, 0.24, 0.5], [2093, 0.48, 0.9]], 'triangle', 0.06],
  breakEnd: [[[1047, 0, 0.35], [1319, 0.14, 0.35], [1568, 0.28, 0.7]], 'sine', 0.07],
};
function pomoSound(which, force = false) { const s = POMO_SOUNDS[which]; if (s) chime(s[0], s[1], s[2], force); }
const SOUNDS = {
  asking: () => playSound('asking'),
  notify: () => playSound('notify'),
  oops: () => playSound('oops'),
  done: () => doneSound && playSound('done'),
};

// ------------------------------------------------------------------
// Night mode: sleepy from 10 PM to 6 AM local time
// ------------------------------------------------------------------
let nightEnabled = true;
let forceNight = qs.get('night') === '1';
function isNight() {
  if (forceNight) return true;
  if (!nightEnabled) return false;
  const h = new Date().getHours();
  return h >= 22 || h < 6;
}

// ------------------------------------------------------------------
// State machine
// states: idle, thinking, working, writing, reading, asking, done, oops, notify, sleeping
// ------------------------------------------------------------------
let state = 'idle';
let stateSince = performance.now();
let lastActivity = performance.now();
let revertTimer = null;
let resumeState = null;
let boopUntil = 0;
let held = new URLSearchParams(location.search).has('held'), dragVx = 0, swing = 0;
let fidget = null, fidgetUntil = 0, nextFidget = performance.now() + 12000;

// what the user is doing (from the foreground app + keyboard/mouse), and who set the current state
let userMode = 'off';      // writing | reading | working | relax | idle | away | off
let source = 'user';       // 'claude' or 'user'
let lastClaude = 0;
const CLAUDE_BUSY = ['thinking', 'working', 'writing', 'reading'];
// the Pomodoro timer, as main last sent it
let pomo = { phase: 'idle' };
let dnd = false;          // focusing with "Hold reminders while I focus": the "Claude is done" sound waits
let heldDone = false;
function userState() {
  if (pomo.phase === 'focus' && !pomo.paused) return 'writing';
  if ((pomo.phase === 'short' || pomo.phase === 'long') && !pomo.paused) return 'stretching';
  if (userMode === 'writing' || userMode === 'reading' || userMode === 'working') return userMode;
  if (userMode === 'away') return 'sleeping';
  return 'idle';
}
function revertToBase() { setState(userState(), { source: 'user' }); }

let sticky = false;      // a 'done' that waits for you
function setState(next, { text, ttl, alert, then, source: src, sticky: stick, quiet } = {}) {
  src = src || 'claude';
  // Claude going quiet hands the pet back to whatever you're doing
  if (src === 'claude' && next === 'idle' && !text) { next = userState(); src = 'user'; }
  if (src === 'user' && state === next && source === 'user' && !text) return;
  if (src === 'claude') lastClaude = performance.now();
  source = src;
  clearTimeout(revertTimer);
  if (next !== 'notify') resumeState = null;
  sticky = !!stick && next === 'done';
  state = next;
  stateSince = performance.now();
  lastActivity = performance.now();
  fidget = null;
  zzz.classList.toggle('hidden', next !== 'sleeping');
  if (next === 'thinking' || next === 'sleeping' || (next === 'idle' && !text) || (src === 'user' && !text)) hideBubble();
  if (text && next !== 'thinking') showBubble({ text, kind: alert ? 'alert' : next === 'oops' ? 'oops' : sticky ? 'done' : '' });
  if (next === 'asking' && alert) SOUNDS.asking();
  if (next === 'oops') SOUNDS.oops();
  // once when Claude finishes (the waiting 'done'): not for the pet's other cheers, not when it comes back after a notification
  if (sticky && !quiet) { if (dnd) heldDone = true; else SOUNDS.done(); }
  if (ttl) revertTimer = setTimeout(() => (then ? setState(then) : revertToBase()), ttl);
  // a waiting 'done' gives up after 20 minutes
  if (sticky) revertTimer = setTimeout(revertToBase, 20 * 60 * 1000);
}

function notify({ app, title, body, ttl }) {
  if (state !== 'notify') resumeState = { state, source, sticky, text: bubble.classList.contains('hidden') ? '' : bubbleText.textContent, alert: bubble.classList.contains('alert') };
  clearTimeout(revertTimer);
  state = 'notify';
  stateSince = performance.now();
  zzz.classList.add('hidden');
  showBubble({ app, title, body, kind: 'notify' });
  SOUNDS.notify();
  revertTimer = setTimeout(() => {
    const r = resumeState || { state: 'idle' };
    resumeState = null;
    if (r.state === 'done' && r.sticky) return setState('done', { text: r.text, sticky: true, quiet: true });
    if (['notify', 'done', 'oops'].includes(r.state) || r.source === 'user') return revertToBase();
    setState(r.state, { text: r.text, alert: r.alert });
  }, ttl || 8000);
}

// ------------------------------------------------------------------
// Pomodoro: the ring, typing while you focus, stretching on breaks
// ------------------------------------------------------------------
const ring = document.getElementById('pomo');
const ringArc = document.getElementById('pomo-arc');
const ringT = document.getElementById('pomo-t');
const RING_LEN = 2 * Math.PI * 20;
ringArc.style.strokeDasharray = RING_LEN;
let pomoGot = 0;          // when the last status arrived (the time left counts down from there)
let pomoSeq = [];         // timers for the end-of-round cheer → question → Claude's done
function onPomo(msg) {
  const before = userState();
  pomo = msg; pomoGot = performance.now();
  const wasDnd = dnd;
  dnd = !!msg.dnd;
  if (wasDnd && !dnd && heldDone) {
    heldDone = false;
    if (state === 'done' && sticky) SOUNDS.done();
  }
  if (!['focus', 'short', 'long', 'ready'].includes(pomo.phase)) heldDone = false;
  // switch between typing, stretching and whatever you're doing, unless Claude or a bubble is busy
  if (userState() !== before && (source === 'user' || state === 'idle') && !['done', 'asking', 'oops', 'notify'].includes(state)) revertToBase();
  updateRing();
}
function pomoLeft() { return pomo.paused ? pomo.left : Math.max(0, pomo.left - (performance.now() - pomoGot)); }
function updateRing() {
  const on = ['focus', 'short', 'long', 'ready'].includes(pomo.phase);
  ring.classList.toggle('hidden', !on);
  if (!on) return;
  ring.classList.toggle('break', pomo.phase === 'short' || pomo.phase === 'long');
  ring.classList.toggle('paused', !!pomo.paused);
  ring.classList.toggle('ready', pomo.phase === 'ready');
  if (pomo.phase === 'ready') { ringArc.style.strokeDashoffset = 0; ringT.textContent = '▶'; return; }
  const left = pomoLeft();
  const frac = pomo.total ? left / pomo.total : 0;
  ringArc.style.strokeDashoffset = RING_LEN * (1 - frac);
  const sec = Math.ceil(left / 1000);
  ringT.textContent = pomo.paused ? '❚❚' : Math.floor(sec / 60) + ':' + String(sec % 60).padStart(2, '0');
}
function clearPomoSeq() { pomoSeq.forEach(clearTimeout); pomoSeq = []; }
function onPomoEvent(name, st) {
  clearPomoSeq();
  lastActivity = performance.now();
  if (name === 'start') {
    const text = st.task ? 'Focusing on “' + st.task.title + '”' : 'Focus time! ' + Math.round(st.total / 60000) + ' min';
    setState('writing', { text, ttl: 3500, source: 'user' });
  } else if (name === 'focus-end') {
    // a Claude "done" that came in while you focused shows again (with its sound) once the cheer is over
    const claudeDone = (state === 'done' && sticky) || heldDone;
    heldDone = false;
    pomoSound('focusEnd');
    const mins = Math.round(st.total / 60000);
    setState('done', { text: '🍅 Nice focus! ' + (st.phase === 'long' ? 'Long break: ' : 'Break: ') + mins + ' min', source: 'user' });
    const steps = [];
    if (st.task) steps.push((next) => {
      showBubble({ text: 'Done with “' + st.task.title + '”?', kind: 'pomo-b', actions: [
        { label: 'Yes ✓', yes: true, onClick: () => { if (window.pet && window.pet.pomoAnswer) window.pet.pomoAnswer(st.task.key, true); else setState('done', { text: 'Ticked off! ✓', ttl: 3000, source: 'user' }); pomoSeq.push(setTimeout(next, 3100)); } },
        { label: 'Not yet', onClick: next },
      ] });
      pomoSeq.push(setTimeout(() => { if (askOpen) hideBubble(); next(); }, 60000));
    });
    if (claudeDone) steps.push(() => setState('done', { text: 'Claude is done! ✓', sticky: true }));
    const run = () => { const f = steps.shift(); if (f) f(run); };
    revertTimer = setTimeout(() => { revertToBase(); run(); }, 4000);
  } else if (name === 'focus-skip') {
    setState('stretching', { text: 'Skipped to the break', ttl: 2500, source: 'user' });
  } else if (name === 'break-end') {
    pomoSound('breakEnd');
    setState('asking', { text: 'Break\'s over! Click me for round ' + st.round, ttl: 8000, source: 'user' });
  } else if (name === 'stop') {
    setState('idle', { text: 'Timer stopped', ttl: 2500, source: 'user' });
  }
}
window.__pomo = (msg) => onPomo(msg);
window.__pomoEvent = onPomoEvent;

const CLAUDE_PLACES = ['Claude', 'terminal', 'coding'];
function onActivity(mode, label) {
  userMode = mode;
  // you switched back to Claude (app, terminal or editor): the "done" has been seen
  if (state === 'done' && sticky && CLAUDE_PLACES.includes(label)) { setTimeout(() => { if (state === 'done' && sticky) revertToBase(); }, 1500); return; }
  // only take over when Claude isn't in the middle of something and nothing needs your attention
  if (source === 'user' || state === 'idle' || (state === 'sleeping' && mode !== 'away')) revertToBase();
}
window.__activity = onActivity;
window.__peek = () => state + '/' + source;

function applyScale(sc) {
  bubble.style.zoom = Math.max(0.74, Math.min(1, sc));
  document.getElementById('pomo').style.zoom = Math.max(0.7, Math.min(1, sc * 1.25));
  zzz.style.zoom = Math.max(0.6, sc);
}
if (qs.get('scale')) applyScale(+qs.get('scale'));

if (window.pet) {
  window.pet.on((msg) => {
    if (msg.type === 'state') setState(msg.state, msg);
    else if (msg.type === 'notify') notify(msg);
    else if (msg.type === 'muted') muted = msg.muted;
    else if (msg.type === 'sound') setSound(msg);
    else if (msg.type === 'playSound') playSound(msg.moment, msg.pack, true);
    else if (msg.type === 'scale') applyScale(msg.scale);
    else if (msg.type === 'character') useCharacter(msg.id);
    else if (msg.type === 'night') nightEnabled = msg.enabled;
    else if (msg.type === 'activity') onActivity(msg.mode, msg.label);
    else if (msg.type === 'drag') dragVx = msg.vx;
    else if (msg.type === 'pomo') onPomo(msg);
    else if (msg.type === 'pomoEvent') onPomoEvent(msg.name, msg.status);
  });
  window.pet.ready && window.pet.ready();
}
if (qs.get('state')) {
  const s = qs.get('state');
  const demo = { asking: 'Need your answer!', working: 'Running npm test', writing: 'Writing main.js', reading: 'Reading notes.md', oops: 'Oops, that failed' };
  if (s === 'notify') notify({ app: 'Phone', title: 'Mom', body: 'Dinner at 7?' });
  else setState(s, { text: qs.get('text') || demo[s] || '', alert: s === 'asking' });
}
// the "How your pet reacts" guide shows this page in a frame and drives it with postMessage
const inGuide = qs.has('guide') && window.parent !== window;
if (inGuide) {
  window.addEventListener('message', (e) => {
    if (e.source !== window.parent) return;
    const msg = e.data || {};
    if (msg.type === 'state') setState(msg.state, msg);
    else if (msg.type === 'notify') notify(msg);
    else if (msg.type === 'muted') muted = msg.muted;
    else if (msg.type === 'sound') setSound(msg);
    else if (msg.type === 'playSound') playSound(msg.moment, msg.pack);
    else if (msg.type === 'character') useCharacter(msg.id);
    else if (msg.type === 'forceNight') { forceNight = !!msg.on; nextYawn = performance.now() + 800; }
    else if (msg.type === 'activity') onActivity(msg.mode, msg.label);
    else if (msg.type === 'held') held = !!msg.on;
    else if (msg.type === 'drag') dragVx = msg.vx;
    else if (msg.type === 'boop') petClick();
    else if (msg.type === 'pomo') onPomo(msg);
    else if (msg.type === 'pomoEvent') onPomoEvent(msg.name, msg.status);
    else if (msg.type === 'fidget') { setState('idle', { source: 'user' }); fidget = msg.name; fidgetUntil = performance.now() + 2600; }
  });
}
window.__setState = setState;
window.__notify = notify;
window.__char = useCharacter;

// ------------------------------------------------------------------
// Poses
// ------------------------------------------------------------------
const lerp = (a, b, k) => a + (b - a) * k;
let nextBlink = 2000, blinkT = -1;
let lookX = 0, lookY = 0, lookTX = 0, lookTY = 0, nextLook = 0;
let nextYawn = performance.now() + 6000, yawnStart = -1e9;

function pose(t, st, age, night, yawn) {
  const p = {
    bob: Math.sin(t * 2.0) * 0.025, squash: 1 + Math.sin(t * 2.0) * 0.015,
    headZ: Math.sin(t * 0.7) * 0.05, headX: 0, headY: 0,
    armLz: -0.35, armLx: 0, armRz: 0.35, armRx: 0,
    earZ: 0, tailAmp: 0.08, tailSpeed: 1.4,
    eyes: 1, happy: 0, mouth: 0, gazeY: 0,
    hat: 0, hammer: 0, cloud: 0, phone: 0, sparkle: 0, bang: 0, hop: 0, lean: 0,
    laptop: 0, magnifier: 0, sweat: 0, nightcap: 0, shiver: 0, tilt: 0,
  };
  switch (st) {
    case 'idle':
      if (fidget === 'wave') { p.armRz = 2.4 + Math.sin(t * 9) * 0.35; p.mouth = 0.6; p.headZ = 0.12; }
      else if (fidget === 'stretch') { p.armLz = -2.8; p.armRz = 2.8; p.squash = 1.06; p.eyes = 0.2; p.mouth = 0.5; }
      else if (fidget === 'hop') { p.hop = Math.max(0, Math.sin(t * 7)) * 0.16; p.happy = 1; p.mouth = 0.5; }
      else if (fidget === 'look') { p.headY = Math.sin(t * 2) * 0.5; p.eyes = 1.1; }
      break;
    case 'thinking': {
      // alternates between "paw on chin" and "looking up, tapping"
      const phase = Math.floor(age / 4) % 2;
      p.cloud = 1;
      if (phase === 0) {
        p.headZ = 0.18 + Math.sin(t * 1.3) * 0.04; p.headX = -0.12;
        p.armRz = 0.2; p.armRx = -2.2; p.eyes = 0.75;
      } else {
        p.headX = -0.22; p.headZ = -0.08; p.gazeY = 1; p.eyes = 1;
        p.armLx = -0.5; p.armLz = -0.2 + Math.sin(t * 6) * 0.08; p.mouth = 0.15;
      }
      p.tailAmp = 0.12; p.tailSpeed = 1.0;
      break;
    }
    case 'working': {
      p.hat = 1; p.hammer = 1;
      const tap = Math.pow(Math.max(0, Math.sin(t * 7.5)), 3);
      p.armRz = 2.3 - tap * 1.0; p.armRx = -0.35;
      p.armLx = -0.9 + Math.sin(t * 7.5) * 0.05; p.armLz = -0.25;
      p.headX = 0.18; p.headZ = Math.sin(t * 3.75) * 0.04;
      p.bob = Math.abs(Math.sin(t * 7.5)) * 0.03; p.lean = 0.06;
      p.tailAmp = 0.14; p.tailSpeed = 3.5; p.mouth = 0.15;
      break;
    }
    case 'writing': {
      // typing away on a little laptop
      p.laptop = 1;
      const a = Math.sin(t * 16), b = Math.sin(t * 16 + Math.PI);
      p.armLx = -1.15 + Math.max(0, a) * 0.18; p.armLz = -0.1;
      p.armRx = -1.15 + Math.max(0, b) * 0.18; p.armRz = 0.1;
      p.headX = 0.28; p.headZ = Math.sin(t * 1.1) * 0.06;
      p.gazeY = -1; p.lean = 0.08;
      p.bob = Math.abs(Math.sin(t * 8)) * 0.012;
      p.tailAmp = 0.12; p.tailSpeed = 2.5; p.mouth = 0.1;
      break;
    }
    case 'reading': {
      // peering through a magnifying glass, scanning left and right
      p.magnifier = 1;
      p.armRx = -1.55; p.armRz = 0.55 + Math.sin(t * 1.6) * 0.15;
      p.headY = Math.sin(t * 1.6) * 0.28; p.headX = 0.08;
      p.armLz = -0.45; p.eyes = 1.15; p.lean = 0.05;
      p.tailAmp = 0.1; p.tailSpeed = 1.8;
      break;
    }
    case 'asking': {
      const wave = Math.sin(t * 9);
      p.armRz = 2.5 + wave * 0.35; p.armRx = -0.3;
      p.hop = Math.max(0, Math.sin(t * 4.5)) * 0.14;
      p.squash = 1 - p.hop * 0.25;
      p.headZ = Math.sin(t * 2.2) * 0.12;
      p.earZ = 0.15; p.eyes = 1.15; p.mouth = 0.8; p.bang = 1;
      p.tailAmp = 0.25; p.tailSpeed = 6;
      break;
    }
    case 'done':
      p.happy = 1; p.sparkle = 1;
      // a burst of hops, then (if it's waiting for you) another little cheer every 6 seconds
      p.hop = Math.max(0, Math.sin(t * 6)) * 0.22 * Math.max(0, 1 - (sticky ? age % 6 : age) / 2.5);
      p.armLz = -2.4 + Math.sin(t * 6) * 0.2; p.armRz = 2.4 - Math.sin(t * 6) * 0.2;
      p.mouth = 0.6; p.tailAmp = 0.3; p.tailSpeed = 5;
      break;
    case 'oops':
      // worried: sweat drop, paws on cheeks, little shiver
      p.sweat = 1; p.shiver = 1;
      p.armLx = -2.5; p.armLz = -0.35; p.armRx = -2.5; p.armRz = 0.35;
      p.eyes = 1.2; p.mouth = 0.5; p.earZ = -0.25; p.headX = 0.05;
      p.tailAmp = 0.04; p.tailSpeed = 8;
      break;
    case 'notify':
      p.phone = 1;
      p.armLz = 0.55; p.armLx = -1.25; p.armRz = -0.55; p.armRx = -1.25;
      p.headX = 0.12; p.headZ = 0.1 + Math.sin(t * 1.5) * 0.05;
      p.eyes = 1.1; p.earZ = 0.12; p.mouth = 0.35;
      p.tailAmp = 0.18; p.tailSpeed = 3;
      break;
    case 'stretching': {
      // a break: big slow stretches from side to side, eyes shut, then a little shake-out
      const cyc = age % 8;
      if (cyc < 6) {
        const s = Math.sin(t * 1.05);
        p.armLz = -2.75 + s * 0.15; p.armRz = 2.75 + s * 0.15;
        p.tilt = s * 0.13; p.headZ = s * 0.2; p.squash = 1.05;
        p.eyes = 0.15; p.happy = 0.2; p.mouth = 0.25 + Math.max(0, Math.sin(t * 0.5)) * 0.3;
      } else {
        p.armLz = -0.6 + Math.sin(t * 14) * 0.25; p.armRz = 0.6 - Math.sin(t * 14) * 0.25;
        p.bob = Math.abs(Math.sin(t * 14)) * 0.02; p.mouth = 0.4; p.happy = 1;
      }
      p.tailAmp = 0.1; p.tailSpeed = 1.2;
      break;
    }
    case 'sleeping':
      p.eyes = 0;
      p.headX = 0.25; p.headZ = 0.22 + Math.sin(t * 0.9) * 0.03;
      p.squash = 1 + Math.sin(t * 1.2) * 0.03; p.bob = 0;
      p.earZ = -0.2; p.tailAmp = 0.03; p.tailSpeed = 0.6;
      break;
  }

  // late at night: droopy eyes, slower moves, a nightcap and the odd yawn
  if (night) {
    if (!p.hat) p.nightcap = 1;
    if (st !== 'sleeping' && st !== 'asking' && st !== 'oops' && p.happy < 0.5) p.eyes = Math.min(p.eyes, st === 'idle' ? 0.42 : 0.62);
    if (st === 'idle') { p.headZ += 0.12; p.headX += 0.1; p.earZ -= 0.15; p.tailSpeed *= 0.6; }
    if (yawn > 0 && st !== 'sleeping' && st !== 'asking') {
      const y = Math.sin(Math.min(1, yawn) * Math.PI);
      p.mouth = Math.max(p.mouth, y * 1.4); p.eyes *= 1 - y * 0.9; p.headX -= y * 0.25;
      if (st === 'idle') { p.armLz = lerp(p.armLz, -2.6, y); p.armRz = lerp(p.armRz, 2.6, y); }
    }
  }
  return p;
}

let cur = pose(0, 'idle', 0, false, 0);
const clock = new THREE.Clock();
let acc = 0;

function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.1);
  acc += dt;
  if (acc < 1 / 40) return;
  const step = acc; acc = 0;
  const now = performance.now();
  const t = now / 1000;
  const age = (now - stateSince) / 1000;
  const night = isNight();

  // naps: after 5 quiet minutes in the day, 1 minute at night
  if (userMode === 'off' && state === 'idle' && now - lastActivity > (night ? 60 : 300) * 1000) setState('sleeping', { source: 'user' });
  // Claude went quiet without saying it was done: go back to following you
  if (source === 'claude' && CLAUDE_BUSY.includes(state) && now - lastClaude > 90000) revertToBase();
  // random little idle fidgets
  if (state === 'idle' && now > nextFidget) {
    const opts = night ? ['stretch', 'look'] : ['wave', 'stretch', 'hop', 'look'];
    fidget = opts[Math.floor(Math.random() * opts.length)];
    fidgetUntil = now + 2200;
    nextFidget = now + 14000 + Math.random() * 16000;
  }
  if (fidget && now > fidgetUntil) fidget = null;
  // yawns at night
  if (night && now > nextYawn && state !== 'sleeping') { yawnStart = now; nextYawn = now + 9000 + Math.random() * 12000; }
  const yawn = night ? (now - yawnStart) / 2200 : 0;

  const target = pose(t, state, age, night, yawn > 0 && yawn < 1 ? yawn : 0);
  if (held) {
    // picked up: arms up, wide eyes, little legs kicking, no hops
    Object.assign(target, { armLz: -2.5 + Math.sin(t * 12) * 0.15, armRz: 2.5 - Math.sin(t * 12) * 0.15, armLx: 0, armRx: 0,
      eyes: 1.2, happy: 0, mouth: 0.7, hop: 0.3, bob: Math.sin(t * 10) * 0.03, squash: 1.05, headX: -0.1, tailAmp: 0.35, tailSpeed: 7 });
  }
  const k = 1 - Math.exp(-step * 9);
  for (const key of Object.keys(target)) cur[key] = lerp(cur[key], target[key], key === 'hop' || key === 'bob' || key === 'armRx' || key === 'armLx' ? Math.min(1, k * 2.2) : k);

  const boop = Math.max(0, (boopUntil - now) / 600);
  const boopSq = Math.sin(boop * Math.PI) * 0.12;

  R.bodyG.position.y = cur.bob + cur.hop;
  R.bodyG.position.x = cur.shiver * Math.sin(t * 40) * 0.015;
  R.bodyG.scale.set(1 + (1 - cur.squash) * 0.6 + boopSq * 0.5, cur.squash - boopSq, 1 + (1 - cur.squash) * 0.6 + boopSq * 0.5);
  R.bodyG.rotation.x = cur.lean;
  R.bodyG.rotation.z = cur.tilt;
  // swing like a pendulum while being dragged
  swing = lerp(swing, held ? Math.max(-0.5, Math.min(0.5, -dragVx * 0.03)) : 0, k * 0.8);
  dragVx *= 0.85;
  R.root.rotation.z = swing;
  R.root.position.set(2.2 * Math.sin(swing), 2.2 * (1 - Math.cos(swing)), 0);
  R.shadow.scale.setScalar(1 - cur.hop * 1.2);

  R.headG.rotation.set(cur.headX + lookY * 0.12, cur.headY + lookX * 0.25, cur.headZ + lookX * -0.05);
  R.armL.pivot.rotation.set(cur.armLx, 0, cur.armLz);
  R.armR.pivot.rotation.set(cur.armRx, 0, cur.armRz);
  for (const e of R.ears) e.pivot.rotation.z = e.base + (e.side ? -e.side * cur.earZ : 0) + Math.sin(t * 3 + e.base) * 0.02;

  // eyes
  if (blinkT < 0 && now > nextBlink) blinkT = 0;
  let blink = 1;
  if (blinkT >= 0) {
    blinkT += step;
    blink = Math.abs(Math.cos(Math.min(1, blinkT / 0.16) * Math.PI));
    if (blinkT > 0.16) { blinkT = -1; nextBlink = now + 2000 + Math.random() * 4000; }
  }
  const asleep = cur.eyes < 0.25 && cur.happy < 0.5;
  const eyeOpen = Math.max(0.06, cur.eyes * blink) * (1 - cur.happy);
  if (now > nextLook) {
    nextLook = now + 1800 + Math.random() * 3500;
    lookTX = state === 'idle' ? (Math.random() - 0.5) * 1.2 : 0;
    lookTY = state === 'idle' ? (Math.random() - 0.5) * 0.6 : 0;
  }
  lookX = lerp(lookX, lookTX, k * 0.5); lookY = lerp(lookY, lookTY, k * 0.5);
  for (const e of R.eyes) {
    e.open.scale.set(Math.min(1.1, 0.9 + cur.eyes * 0.1), Math.max(0.0001, Math.min(1.2, eyeOpen)), 1);
    e.open.visible = cur.happy < 0.5 && !asleep;
    e.happy.visible = cur.happy >= 0.5 || asleep;
    e.happy.rotation.z = asleep ? Math.PI : 0;
    e.happy.position.y = asleep ? 0.02 : -0.03;
    e.open.position.set(lookX * 0.03, lookY * 0.02 + cur.gazeY * 0.035, e.open.position.z);
  }
  R.mouthSet(cur.mouth);
  R.tailUpdate(t, cur.tailAmp, cur.tailSpeed);
  R.extraUpdate(t, state);

  const pop = (obj, on, base = 1) => {
    obj.userData.s = lerp(obj.userData.s, on, Math.min(1, k * 1.2));
    obj.scale.setScalar(obj.userData.s < 0.02 ? 0.0001 : obj.userData.s * base);
    obj.visible = obj.userData.s > 0.02;
  };
  pop(R.hat, cur.hat > 0.5 ? 1 : 0, 0.82);
  pop(R.hammer, cur.hammer > 0.5 ? 1 : 0, 1.2);
  pop(R.cloud, cur.cloud > 0.5 ? 1 : 0);
  pop(R.phone, cur.phone > 0.5 ? 1 : 0, 0.85);
  pop(R.bang, cur.bang > 0.5 ? 1 : 0);
  pop(R.laptop, cur.laptop > 0.5 ? 1 : 0, 1.1);
  pop(R.magnifier, cur.magnifier > 0.5 ? 1 : 0, 1.15);
  pop(R.nightcap, cur.nightcap > 0.5 ? 1 : 0, 1.2);
  pop(R.sweat, cur.sweat > 0.5 ? 1 : 0);
  if (R.cloud.visible) {
    R.cloud.position.y = R.cloud.userData.y + Math.sin(t * 1.6) * 0.05;
    R.cloudDots.forEach((d, i) => { const b = Math.max(0, Math.sin(t * 5 - i * 0.9)); d.position.y = 0.02 + b * 0.09; d.scale.set(0.075 * (1 + b * 0.3), 0.075 * (1 + b * 0.3), 0.06); });
  }
  if (R.bang.visible) R.bang.rotation.z = -0.3 + Math.sin(t * 10) * 0.12;
  if (R.phone.visible) R.scr.material.color.setHSL(0.57, 0.8, 0.78 + Math.sin(t * 6) * 0.06);
  if (R.laptop.visible) R.glow.material.color.setHSL(0.55, 0.7, 0.75 + Math.sin(t * 9) * 0.05);
  if (R.sweat.visible) {
    if (R.sweat.userData.y0 == null) R.sweat.userData.y0 = R.sweat.position.y;
    R.sweat.position.y = R.sweat.userData.y0 - ((t * 0.6) % 1) * 0.15;
  }

  R.sparkles.forEach((s, i) => {
    s.userData.s = lerp(s.userData.s, cur.sparkle > 0.5 ? 1 : 0, k);
    s.visible = s.userData.s > 0.03;
    if (!s.visible) return;
    const a = s.userData.a + t * 0.9;
    const r = 1.55 + Math.sin(t * 3 + i) * 0.1;
    s.position.set(Math.cos(a) * r, R.sparkleY + Math.sin(a) * 1.0, 0.4 + Math.sin(a) * 0.3);
    s.rotation.set(0, t * 2 + i, t * 1.5 + i);
    s.scale.setScalar(s.userData.s * (0.8 + 0.3 * Math.sin(t * 6 + i)));
  });

  placeRing();
  renderer.render(scene, camera);
}

// the ring floats just above the top of the head; it ducks to the side while a bubble is up
const headBox = new THREE.Box3();
const ringPt = new THREE.Vector3();
let ringChar = null, ringTop = 0, ringFrame = 0;
function placeRing() {
  if (ring.classList.contains('hidden')) return;
  if (ringChar !== R) {
    ringChar = R; headBox.makeEmpty();
    R.root.updateMatrixWorld(true);
    // only the body itself: props like the hat or thought cloud are hidden groups higher up
    const shown = (o) => { for (; o; o = o.parent) if (!o.visible || (o.userData.s !== undefined && o.userData.s < 0.5)) return false; return true; };
    for (const m of R.pickables) if (shown(m)) headBox.expandByObject(m);
    ringTop = headBox.max.y;
  }
  ringPt.set(0, ringTop + 0.02, 0).applyMatrix4(R.root.matrixWorld).project(camera);
  const zoom = parseFloat(ring.style.zoom) || 1;
  const x = (ringPt.x + 1) / 2 * window.innerWidth, y = (1 - ringPt.y) / 2 * window.innerHeight;
  const bubbleUp = !bubble.classList.contains('hidden');
  const r = bubble.getBoundingClientRect();
  let left = x / zoom, top = y / zoom - 50;
  // a bubble is up: sit just under it, beside the head
  if (bubbleUp && top * zoom < r.bottom + 4) { left = Math.min((x + 64 * zoom) / zoom, window.innerWidth / zoom - 26); top = (r.bottom + 4) / zoom; }
  ring.style.left = left + 'px';
  ring.style.top = Math.max(2, top) + 'px';
  if (++ringFrame % 8 === 0) updateRing();
}

function resize() {
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}
window.addEventListener('resize', resize);
resize();
animate();

// ------------------------------------------------------------------
// Mouse: click-through except over the character or the bubble
// ------------------------------------------------------------------
const ray = new THREE.Raycaster();
const ndc = new THREE.Vector2();
let over = false;
function hitTest(x, y) {
  const r = bubble.getBoundingClientRect();
  if (!bubble.classList.contains('hidden') && x >= r.left && x <= r.right && y >= r.top && y <= r.bottom) return true;
  const rr = ring.getBoundingClientRect();
  if (!ring.classList.contains('hidden') && x >= rr.left && x <= rr.right && y >= rr.top && y <= rr.bottom) return true;
  ndc.set((x / window.innerWidth) * 2 - 1, -(y / window.innerHeight) * 2 + 1);
  ray.setFromCamera(ndc, camera);
  return ray.intersectObjects(R.pickables, false).some((h) => h.object.visible);
}
window.addEventListener('mousemove', (e) => {
  if (press) return;
  const o = hitTest(e.clientX, e.clientY);
  if (o !== over) { over = o; window.pet && window.pet.mouseOver(o); document.body.style.cursor = o ? 'pointer' : 'default'; }
});
window.addEventListener('mouseleave', () => { if (over) { over = false; window.pet && window.pet.mouseOver(false); } });
// left button: a quick click boops / dismisses; press and move to pick the pet up and drag it anywhere
let press = null;     // { x, y, dragging }
const IS_MAC_UA = /Mac/i.test(navigator.platform || navigator.userAgent);
let menuOpenedAt = 0;
function openMenu() {
  if (performance.now() - menuOpenedAt < 600) return;   // pointerdown and contextmenu both fire for one click
  menuOpenedAt = performance.now();
  window.pet && window.pet.showMenu();
}
function petClick() {
  window.pet && window.pet.clicked && window.pet.clicked(state);
  boopUntil = performance.now() + 600;
  lastActivity = performance.now();
  if (state === 'sleeping') setState('idle', { text: isNight() ? 'Five more minutes…' : 'Oh! I am awake', ttl: 2500, source: 'user' });
  else if (['asking', 'notify', 'done', 'oops'].includes(state)) { hideBubble(); revertToBase(); }
  else if (state === 'idle') { setState('idle', { source: 'user', text: ['Hehe', 'Boop!', 'Hi there', '♡'][Math.floor(Math.random() * 4)], ttl: 1800 }); }
}
window.addEventListener('pointerdown', (e) => {
  if (!over) return;
  // right button, or on a Mac a Control-click (two-finger click on a trackpad sends the right button)
  if (e.button === 2 || (IS_MAC_UA && e.button === 0 && e.ctrlKey)) { openMenu(); return; }
  if (e.button !== 0) return;
  // buttons in the bubble answer the question; the ring pauses or resumes the timer
  if (e.target.closest && e.target.closest('.actions button')) return;
  if (e.target.closest && e.target.closest('#pomo')) { if (window.pet && window.pet.pomoRing) window.pet.pomoRing(); else if (inGuide) window.parent.postMessage({ type: 'pomo-ring' }, '*'); return; }
  press = { x: e.screenX, y: e.screenY, dragging: false };
  try { document.body.setPointerCapture(e.pointerId); } catch {}
});
window.addEventListener('pointermove', (e) => {
  if (press && press.dragging && inGuide) { dragVx = dragVx * 0.5 + e.movementX * 2; return; }
  if (!press || press.dragging) return;
  if (Math.hypot(e.screenX - press.x, e.screenY - press.y) > 5) {
    press.dragging = true;
    held = true;
    document.body.style.cursor = 'grabbing';
    window.pet && window.pet.dragStart();
  }
});
function endPress(e) {
  if (!press) return;
  const p = press; press = null;
  try { document.body.releasePointerCapture(e.pointerId); } catch {}
  if (p.dragging) {
    held = false;
    boopUntil = performance.now() + 600;   // little squash when it lands
    document.body.style.cursor = 'pointer';
    window.pet && window.pet.dragEnd();
  } else if (e.type === 'pointerup') petClick();
}
window.addEventListener('pointerup', endPress);
window.addEventListener('pointercancel', endPress);
window.addEventListener('blur', () => { if (press && press.dragging) endPress({ type: 'blur' }); });
window.addEventListener('contextmenu', (e) => {
  e.preventDefault();
  // backup for when the press itself never reached us (some Mac trackpad settings)
  if (IS_MAC_UA && (over || hitTest(e.clientX, e.clientY))) openMenu();
});

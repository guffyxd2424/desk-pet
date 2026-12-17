// "How your pet reacts": a list of every reaction, with a live pet that plays each one
import { CHARACTERS } from './characters.js';

const qs = new URLSearchParams(location.search);
const IS_MAC = qs.get('platform') === 'darwin';
let char = CHARACTERS.some((c) => c.id === qs.get('char')) ? qs.get('char') : 'redpanda';
let muted = qs.get('muted') === '1';
let soundPack = qs.get('pack') || 'chimes';
const volume = qs.has('volume') ? +qs.get('volume') : 0.5;
const PACKS = [['chimes', 'Chimes'], ['squeaks', 'Cute squeaks'], ['retro', 'Retro 8-bit'], ['bells', 'Soft bells'], ['alien', 'Alien chatter']];
if (!PACKS.some(([id]) => id === soundPack)) soundPack = 'chimes';

const frame = document.getElementById('pet');
frame.src = 'index.html?guide=1&scale=1&char=' + encodeURIComponent(char);
const send = (msg) => frame.contentWindow && frame.contentWindow.postMessage(msg, '*');
frame.addEventListener('load', () => {
  send({ type: 'muted', muted });
  send({ type: 'sound', pack: soundPack, volume, doneSound: qs.get('doneSound') !== '0' });
  send({ type: 'state', state: 'done', text: 'Hi! Press Try it and watch me', ttl: 3500, source: 'user', quiet: true });
});

// little helpers for the Try it buttons
let timers = [];
function later(ms, fn) { timers.push(setTimeout(fn, ms)); }
let nightByTry = false;   // night turned on by the Night time card (not the checkbox) ends with the next try
function calm() {
  timers.forEach(clearTimeout); timers = [];
  send({ type: 'pomo', phase: 'idle' });
  showAgenda(false);
  if (nightByTry) setNight(false);
  send({ type: 'held', on: false });
  send({ type: 'activity', mode: 'off', label: '' });
  send({ type: 'state', state: 'idle', source: 'user' });
}
const state = (s, extra = {}) => () => send({ type: 'state', state: s, ttl: 7000, ...extra });
const userMode = (mode, label) => () => {
  send({ type: 'activity', mode, label });
  later(7000, () => send({ type: 'activity', mode: 'off', label: '' }));
};
const RIGHT_CLICK = IS_MAC ? 'Right-click or Control-click the pet (or click the menu bar icon)' : 'Right-click the pet';
const CLAUDE_ON = RIGHT_CLICK + ' → Connect to Claude Code, then restart Claude Code.';
const SETTINGS = RIGHT_CLICK + ' → Pet settings → ';
const FOLLOW_ON = SETTINGS + 'Work along with me (on by default).';
const TODO_ON = RIGHT_CLICK + ' → To-do list… and add your Google Calendar, Google Sheet or Excel file.';
const POMO_KEY = IS_MAC ? '⌘⌥P' : 'Ctrl+Alt+P';
const POMO_ON = RIGHT_CLICK + ' → 🍅 Pomodoro timer → Start focus, or press ' + POMO_KEY + ' anywhere.';
// the guide's own pretend timer, so the ring counts down like the real one
const MIN = 60000;
const pomoStatus = (phase, mins, extra = {}) => ({ phase, left: mins * MIN - 1000, total: mins * MIN, paused: false, round: 1, rounds: 4, task: null, ...extra });
const DEMO_TASK = { key: 'demo', title: 'Write the report' };

const SECTIONS = [
  {
    title: 'While Claude is working',
    intro: 'These come from Claude Code, the Claude desktop app and claude.ai. Claude always comes first: while it is busy, its actions win over yours.',
    items: [
      { icon: '💭', name: 'Thinking', when: 'You send Claude a message, or it is between steps.',
        does: 'Rests a paw on its chin or looks up, under a thought cloud.', on: CLAUDE_ON, run: state('thinking') },
      { icon: '💻', name: 'Writing', when: 'Claude writes or edits a file.',
        does: 'Types on its little laptop. The bubble says which file.', on: CLAUDE_ON, run: state('writing', { text: 'Editing main.js' }) },
      { icon: '🔍', name: 'Reading and searching', when: 'Claude reads files, searches, or opens a web page.',
        does: 'Peers through a magnifying glass.', on: CLAUDE_ON, run: state('reading', { text: 'Reading notes.md' }) },
      { icon: '🔨', name: 'Running commands', when: 'Claude runs a command or uses another tool.',
        does: 'Puts on a hard hat and taps a hammer.', on: CLAUDE_ON, run: state('working', { text: 'Running npm test' }) },
      { icon: '❗', name: 'Needs your answer', when: 'Claude asks permission to use a tool, or is waiting for you to reply.',
        does: 'Waves, bounces, shows a "!" and plays your sound. The yellow bubble wiggles until you click the pet.', on: CLAUDE_ON,
        run: () => send({ type: 'state', state: 'asking', text: 'Can I use Bash?', alert: true }) },
      { icon: '💦', name: 'Oops', when: 'A step Claude tried failed.',
        does: 'Gets a sweat drop, covers its cheeks, shivers a little and plays your oops sound, then goes back to thinking.', on: CLAUDE_ON,
        run: () => { send({ type: 'state', state: 'oops', text: 'Oops, that didn\'t work', ttl: 3500, then: 'thinking' }); later(7500, calm); } },
      { icon: '🎉', name: 'Claude is done', when: 'Claude finishes its turn.',
        does: 'Cheers with sparkles, plays a happy little sound once and shows a green "Claude is done! ✓" bubble. It waits for you: it cheers again every few seconds until you click the pet or switch back to Claude, your terminal or your editor (it gives up after 20 minutes).',
        on: 'Works with Claude Code once connected, and with notifications from the Claude app or claude.ai in your browser.',
        run: () => send({ type: 'state', state: 'done', text: 'Claude is done! ✓', sticky: true }) },
    ],
  },
  {
    title: 'Messages and reminders',
    items: [
      { icon: '📱', name: 'A notification arrives', when: IS_MAC ? 'Any Mac notification, including iPhone ones through iPhone Mirroring.' : 'Any Windows notification, including phone ones through Phone Link.',
        does: 'Plays your sound and holds up a phone showing the app, the sender and the message for 8 seconds, then goes back to what it was doing.',
        on: IS_MAC ? RIGHT_CLICK + ' → Allow notifications (Full Disk Access)… and switch Desk Pet on.' : RIGHT_CLICK + ' → Show Windows and phone notifications (on by default).',
        run: () => send({ type: 'notify', app: 'Phone', title: 'Mom', body: 'Dinner at 7?' }) },
      { icon: '📅', name: 'Something with a time is coming up', when: '30 minutes before a calendar event or a to-do with a time from your sheet or Excel file (10, 15 or 60 if you prefer, in the To-do list window).',
        does: 'Holds up its phone with the thing, the time and the place (📅 for events, ⏰ for to-dos). It stays up for 5 minutes or until you click the pet. Reminders that arrive together take turns.',
        on: TODO_ON,
        run: () => send({ type: 'notify', app: '📅 In 30 min', title: 'Team standup', body: 'at 10:00 AM · Room 4', ttl: 20000 }) },
      { icon: '📌', name: 'A to-do is due today or tomorrow', when: 'A to-do with a date but no time: the afternoon before (from 4 PM) and on the morning of the day. Never while you are away, so you see it when you are back.',
        does: 'Holds up its phone with the to-do, or with "3 things tomorrow" and their names when there are several. It stays up for a minute.',
        on: TODO_ON + ' Crossed out things stop reminding you.',
        run: () => send({ type: 'notify', app: '📌 Tomorrow', title: '3 things tomorrow', body: 'Dentist, Gym, Buy a gift', ttl: 20000 }) },
      { icon: '🗒️', name: 'Today\'s card', when: 'When the computer starts, the first time it wakes each day or you come back to it, and when you click a calm pet.',
        does: 'A yellow sticky note pops up above the pet with up to 4 things for today (timed things first, then overdue ones), plus what is coming tomorrow. Click it for the full list.',
        on: TODO_ON + ' Or ' + (IS_MAC ? 'use the menu' : 'right-click the pet') + ' → Show today\'s to-do list.',
        run: () => { showAgenda(true); later(12000, () => showAgenda(false)); } },
      { icon: '⬆️', name: 'A new version is ready', when: 'Desk Pet finds an update (it checks every few hours).',
        does: 'Holds up its phone saying "New version! Click me to update". Click the pet to install it now, or it installs by itself next time you step away.',
        run: () => send({ type: 'notify', app: 'Desk Pet', title: 'New version 2.10.0!', body: 'Click me to update', ttl: 9000 }) },
    ],
  },
  {
    title: 'Pomodoro timer',
    intro: 'Focus in rounds: 25 minutes of work, a 5 minute break, and a 15 minute break after every 4th round. A ring above the pet\'s head counts down; click it to pause or resume. Change the lengths under 🍅 Pomodoro timer → Timer lengths.',
    items: [
      { icon: '🍅', name: 'Focus round', when: 'You start the timer from the menu or with ' + POMO_KEY + '. You can pick one of today\'s to-dos to focus on.',
        does: 'A red ring appears above its head and counts down. The pet types on its laptop with you the whole time, and says which to-do you are on.', on: POMO_ON,
        run: () => { send({ type: 'pomoEvent', name: 'start', status: pomoStatus('focus', 25, { task: DEMO_TASK }) }); send({ type: 'pomo', ...pomoStatus('focus', 25, { task: DEMO_TASK }), dnd: true }); } },
      { icon: '🎉', name: 'Round done', when: 'The focus time runs out.',
        does: 'Plays a kitchen-timer ding, cheers and adds a tomato to today\'s count. If you picked a to-do, it asks "Done with …?": Yes ✓ crosses it off your list.', on: POMO_ON,
        run: () => {
          send({ type: 'pomo', ...pomoStatus('focus', 25, { left: 1000, task: DEMO_TASK }), dnd: true });
          later(300, () => { send({ type: 'pomoEvent', name: 'focus-end', status: pomoStatus('short', 5, { task: DEMO_TASK }) }); send({ type: 'pomo', ...pomoStatus('short', 5) }); });
        } },
      { icon: '🧘', name: 'Break', when: 'A break is on (5 minutes, or 15 after every 4th round).',
        does: 'The ring turns green and the pet stretches its arms up and sways side to side, with a little shake-out now and then.', on: POMO_ON,
        run: () => send({ type: 'pomo', ...pomoStatus('short', 5) }) },
      { icon: '⏰', name: 'Break\'s over', when: 'The break runs out.',
        does: 'Plays a bright little chime, waves and says "Break\'s over!". The ring shows ▶ and waits: click the pet or press ' + POMO_KEY + ' to start the next round.', on: POMO_ON,
        run: () => { send({ type: 'pomoEvent', name: 'break-end', status: pomoStatus('ready', 0, { round: 2 }) }); send({ type: 'pomo', ...pomoStatus('ready', 0, { round: 2, left: 0, total: 0 }) }); } },
      { icon: '🔕', name: 'Do not disturb', when: 'While you focus.',
        does: 'Calendar and to-do reminders wait until your break, and the "Claude is done" sound plays at the break instead. Meetings starting in 10 minutes or less still come through straight away. Phone notifications are not held.',
        on: RIGHT_CLICK + ' → 🍅 Pomodoro timer → Hold reminders while I focus (on by default).',
        run: () => {
          send({ type: 'pomo', ...pomoStatus('focus', 25), dnd: true });
          later(1500, () => send({ type: 'notify', app: '📅 In 8 min', title: 'Team standup', body: 'at 10:00 AM · Room 4', ttl: 8000 }));
        } },
      { icon: '📊', name: 'Tomato count', when: 'Every focus round you finish (skipped rounds don\'t count).',
        does: 'The menu shows today\'s tomatoes, like 🍅🍅🍅, and your streak of days in a row with at least one.',
        on: RIGHT_CLICK + ' → 🍅 Pomodoro timer.',
        run: () => send({ type: 'state', state: 'done', text: 'Today: 🍅🍅🍅 · 5-day streak 🔥', ttl: 4000, source: 'user' }) },
    ],
  },
  {
    title: 'Working along with you',
    intro: 'When Claude is quiet, the pet copies what you are doing, based on the app in front. Nothing is recorded or sent anywhere.',
    items: [
      { icon: '⌨️', name: 'Coding, writing docs or email', when: 'Your editor, a document, a chat app or Claude is in front.',
        does: 'Types on its laptop along with you.', on: FOLLOW_ON, run: userMode('writing', 'coding') },
      { icon: '👷', name: 'Terminal or design app', when: 'A terminal or a design app like Figma is in front.',
        does: 'Wears a hard hat and taps a hammer.', on: FOLLOW_ON, run: userMode('working', 'terminal') },
      { icon: '🌐', name: 'Browsing', when: 'You are reading in a web browser.',
        does: 'Peers through a magnifying glass.', on: FOLLOW_ON, run: userMode('reading', 'browsing') },
      { icon: '🍿', name: 'Videos or games', when: 'You are watching something or playing.',
        does: 'Relaxes, with the odd fidget.', on: FOLLOW_ON, run: userMode('relax', 'watching') },
      { icon: '😴', name: 'You step away', when: 'No typing or mouse for 3 minutes.',
        does: 'Naps with floating Z\'s until you are back.', on: FOLLOW_ON, run: userMode('away', '') },
    ],
  },
  {
    title: 'On its own',
    items: [
      { icon: '👋', name: 'Little fidgets', when: 'Nothing has happened for a while (every 15 to 30 seconds).',
        does: 'Waves, stretches, hops or looks around.',
        run: () => { const f = ['wave', 'stretch', 'hop', 'look']; f.forEach((name, i) => later(i * 2700, () => send({ type: 'fidget', name }))); } },
      { icon: '💤', name: 'Naps', when: 'Idle for 5 minutes (1 minute at night) with Work along with me turned off.',
        does: 'Closes its eyes and sleeps. Click it to wake it up.', run: () => send({ type: 'state', state: 'sleeping', source: 'user' }) },
      { icon: '🌙', name: 'Night time', when: 'Between 10 PM and 6 AM.',
        does: 'Wears a nightcap, has droopy eyes, yawns now and then and naps sooner.',
        on: SETTINGS + 'Sleepy at night (on by default).',
        run: () => { setNight(true); nightByTry = true; later(9000, () => setNight(false)); } },
    ],
  },
  {
    title: 'You and your pet',
    items: [
      { icon: '👆', name: 'Click it', when: 'You click the pet.',
        does: 'Squishes and says "Boop!", "Hehe" or "♡". A click also closes any bubble, wakes it up if it is napping, and shows or hides Today\'s card once you have a to-do list.',
        run: () => send({ type: 'boop' }) },
      { icon: '✋', name: 'Pick it up', when: 'You press on the pet and move the mouse.',
        does: 'Raises its arms, kicks its little legs and swings as you carry it. It lands with a squish and remembers the spot.',
        on: SETTINGS + 'Move to corner puts it back.',
        run: () => {
          send({ type: 'held', on: true });
          let n = 0;
          const swing = setInterval(() => send({ type: 'drag', vx: Math.sin(n++ / 3) * 14 }), 50);
          timers.push(swing);
          later(3000, () => { clearInterval(swing); send({ type: 'held', on: false }); send({ type: 'boop' }); });
        } },
      { icon: '🎨', name: 'Pick a character', when: 'You choose one of 8 buddies.',
        does: 'Cheers and says hi. Try the menu under the pet here to meet them all.',
        on: SETTINGS + 'Character.', run: () => setChar(CHARACTERS[(CHARACTERS.findIndex((c) => c.id === char) + 1) % CHARACTERS.length].id) },
      { icon: '🔔', name: 'Pick a sound', when: 'You choose how the pet sounds: Chimes, Cute squeaks, Retro 8-bit, Soft bells or Alien chatter.',
        does: 'The pet makes a sound when Claude needs you, when Claude is done, when something fails, and for notifications and reminders. You can turn off just the "Claude is done" sound there too. Try it plays the next pack.',
        on: SETTINGS + 'Sound, or Volume and preview… for a volume slider and ▶ buttons.',
        run: () => {
          setPack(PACKS[(PACKS.findIndex(([id]) => id === soundPack) + 1) % PACKS.length][0]);
          const name = PACKS.find(([id]) => id === soundPack)[1];
          send({ type: 'state', state: 'idle', source: 'user', text: name + (muted ? ' (sound is off)' : ''), ttl: 2500 });
          send({ type: 'playSound', moment: 'asking' });
        } },
    ],
  },
];

// ---------- build the page ----------
const root = document.getElementById('sections');
for (const sec of SECTIONS) {
  const s = document.createElement('section');
  const h = document.createElement('h2'); h.textContent = sec.title; s.append(h);
  if (sec.intro) { const p = document.createElement('p'); p.className = 'intro'; p.textContent = sec.intro; s.append(p); }
  const grid = document.createElement('div'); grid.className = 'cards';
  for (const it of sec.items) {
    const c = document.createElement('article'); c.className = 'card';
    c.innerHTML = '<div class="icon"></div><div class="body"><h3></h3><p class="when"><b>When</b> <span></span></p><p class="does"></p></div>';
    c.querySelector('.icon').textContent = it.icon;
    c.querySelector('h3').textContent = it.name;
    c.querySelector('.when span').textContent = it.when;
    c.querySelector('.does').textContent = it.does;
    if (it.on) { const o = document.createElement('p'); o.className = 'on'; o.textContent = it.on; c.querySelector('.body').append(o); }
    const b = document.createElement('button'); b.textContent = 'Try it ▶';
    b.addEventListener('click', () => {
      calm();
      document.querySelectorAll('.card.playing').forEach((x) => x.classList.remove('playing'));
      c.classList.add('playing');
      setTimeout(() => c.classList.remove('playing'), 1200);
      setTimeout(it.run, 60);
    });
    c.append(b);
    grid.append(c);
  }
  s.append(grid);
  root.append(s);
}

// ---------- controls under the pet ----------
const sel = document.getElementById('char');
for (const c of CHARACTERS) { const o = document.createElement('option'); o.value = c.id; o.textContent = c.name; sel.append(o); }
sel.value = char;
function setChar(id) {
  char = id; sel.value = id;
  calm();
  send({ type: 'character', id });
  const name = CHARACTERS.find((c) => c.id === id).name.toLowerCase();
  send({ type: 'state', state: 'done', text: 'Hi, I\'m your ' + name + '!', ttl: 3000 });
}
sel.addEventListener('change', () => setChar(sel.value));

const sound = document.getElementById('sound');
sound.checked = !muted;
sound.addEventListener('change', () => { muted = !sound.checked; send({ type: 'muted', muted }); });

const pack = document.getElementById('pack');
for (const [id, name] of PACKS) { const o = document.createElement('option'); o.value = id; o.textContent = name; pack.append(o); }
pack.value = soundPack;
function setPack(id) { soundPack = id; pack.value = id; send({ type: 'sound', pack: id, volume }); }
pack.addEventListener('change', () => { setPack(pack.value); send({ type: 'playSound', moment: 'notify' }); });

// Today's card: the real sticky note, filled with sample things
const agenda = document.getElementById('agenda');
agenda.src = 'agenda.html?demo=1';
function showAgenda(on) { agenda.classList.toggle('hidden', !on); }
window.addEventListener('message', (e) => {
  // the ring on the guide's pet: pretend to pause and resume
  if (e.source === frame.contentWindow && e.data && e.data.type === 'pomo-ring') { send({ type: 'state', state: 'idle', text: 'In the real pet this pauses the timer', ttl: 2500, source: 'user' }); return; }
  if (e.source !== agenda.contentWindow) return;
  if (e.data && e.data.type === 'agenda-close') showAgenda(false);
  if (e.data && e.data.type === 'agenda-size') agenda.style.height = Math.max(60, Math.min(340, +e.data.h || 200)) + 'px';
});

const night = document.getElementById('night');
function setNight(on) { night.checked = on; nightByTry = false; send({ type: 'forceNight', on }); }
night.addEventListener('change', () => setNight(night.checked));

document.getElementById('reset').addEventListener('click', () => { calm(); setNight(false); });

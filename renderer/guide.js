// "How your pet reacts": a list of every reaction, with a live pet that plays each one
import { CHARACTERS } from './characters.js';

const qs = new URLSearchParams(location.search);
const IS_MAC = qs.get('platform') === 'darwin';
let char = CHARACTERS.some((c) => c.id === qs.get('char')) ? qs.get('char') : 'redpanda';
let muted = qs.get('muted') === '1';
const soundPack = qs.get('pack') || 'chimes';
const volume = qs.has('volume') ? +qs.get('volume') : 0.5;

const frame = document.getElementById('pet');
frame.src = 'index.html?guide=1&scale=1&char=' + encodeURIComponent(char);
const send = (msg) => frame.contentWindow && frame.contentWindow.postMessage(msg, '*');
frame.addEventListener('load', () => {
  send({ type: 'muted', muted });
  send({ type: 'sound', pack: soundPack, volume });
  send({ type: 'state', state: 'done', text: 'Hi! Press Try it and watch me', ttl: 3500, source: 'user', quiet: true });
});

// little helpers for the Try it buttons
let timers = [];
function later(ms, fn) { timers.push(setTimeout(fn, ms)); }
let nightByTry = false;   // night turned on by the Night time card (not the checkbox) ends with the next try
function calm() {
  timers.forEach(clearTimeout); timers = [];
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
const RIGHT_CLICK = IS_MAC ? 'Click the menu bar icon (or right-click the pet)' : 'Right-click the pet';
const CLAUDE_ON = RIGHT_CLICK + ' → Connect to Claude Code, then restart Claude Code.';
const FOLLOW_ON = RIGHT_CLICK + ' → Work along with me (on by default).';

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
        does: 'Waves, bounces, shows a "!" and plays a chime. The yellow bubble wiggles until you click the pet.', on: CLAUDE_ON,
        run: () => send({ type: 'state', state: 'asking', text: 'Can I use Bash?', alert: true }) },
      { icon: '💦', name: 'Oops', when: 'A step Claude tried failed.',
        does: 'Gets a sweat drop, covers its cheeks and shivers a little, then goes back to thinking.', on: CLAUDE_ON,
        run: () => { send({ type: 'state', state: 'oops', text: 'Oops, that didn\'t work', ttl: 3500, then: 'thinking' }); later(7500, calm); } },
      { icon: '🎉', name: 'Claude is done', when: 'Claude finishes its turn.',
        does: 'Cheers with sparkles and a green "Claude is done! ✓" bubble. It waits for you: it cheers again every few seconds until you click the pet or switch back to Claude, your terminal or your editor (it gives up after 20 minutes).',
        on: 'Works with Claude Code once connected, and with notifications from the Claude app or claude.ai in your browser.',
        run: () => send({ type: 'state', state: 'done', text: 'Claude is done! ✓', sticky: true }) },
    ],
  },
  {
    title: 'Messages and reminders',
    items: [
      { icon: '📱', name: 'A notification arrives', when: IS_MAC ? 'Any Mac notification, including iPhone ones through iPhone Mirroring.' : 'Any Windows notification, including phone ones through Phone Link.',
        does: 'Holds up a phone showing the app, the sender and the message for 8 seconds, then goes back to what it was doing.',
        on: IS_MAC ? RIGHT_CLICK + ' → Allow notifications (Full Disk Access)… and switch Desk Pet on.' : RIGHT_CLICK + ' → Show Windows and phone notifications (on by default).',
        run: () => send({ type: 'notify', app: 'Phone', title: 'Mom', body: 'Dinner at 7?' }) },
      { icon: '📅', name: 'A calendar event is coming up', when: '30 minutes before a timed Google Calendar event (or 10, 15 or 60, your choice).',
        does: 'Holds up its phone with the event, time and place. It stays up for 5 minutes or until you click the pet.',
        on: RIGHT_CLICK + ' → Google Calendar reminders → Connect (paste calendar link).',
        run: () => send({ type: 'notify', app: '📅 In 30 min', title: 'Team standup', body: 'at 10:00 AM · Room 4', ttl: 20000 }) },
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
        on: RIGHT_CLICK + ' → Sleepy at night (on by default).',
        run: () => { setNight(true); nightByTry = true; later(9000, () => setNight(false)); } },
    ],
  },
  {
    title: 'You and your pet',
    items: [
      { icon: '👆', name: 'Click it', when: 'You click the pet.',
        does: 'Squishes and says "Boop!", "Hehe" or "♡". A click also closes any bubble, and wakes it up if it is napping.',
        run: () => send({ type: 'boop' }) },
      { icon: '✋', name: 'Pick it up', when: 'You press on the pet and move the mouse.',
        does: 'Raises its arms, kicks its little legs and swings as you carry it. It lands with a squish and remembers the spot.',
        on: RIGHT_CLICK + ' → Move to corner puts it back.',
        run: () => {
          send({ type: 'held', on: true });
          let n = 0;
          const swing = setInterval(() => send({ type: 'drag', vx: Math.sin(n++ / 3) * 14 }), 50);
          timers.push(swing);
          later(3000, () => { clearInterval(swing); send({ type: 'held', on: false }); send({ type: 'boop' }); });
        } },
      { icon: '🎨', name: 'Pick a character', when: 'You choose one of 8 buddies.',
        does: 'Cheers and says hi. Try the menu under the pet here to meet them all.',
        on: RIGHT_CLICK + ' → Character.', run: () => setChar(CHARACTERS[(CHARACTERS.findIndex((c) => c.id === char) + 1) % CHARACTERS.length].id) },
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

const night = document.getElementById('night');
function setNight(on) { night.checked = on; nightByTry = false; send({ type: 'forceNight', on }); }
night.addEventListener('change', () => setNight(night.checked));

document.getElementById('reset').addEventListener('click', () => { calm(); setNight(false); });

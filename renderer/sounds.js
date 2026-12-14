// the Sound window: on/off, volume, and which sound pack the pet uses
const PACKS = [
  { icon: '🔔', id: 'chimes', name: 'Chimes', blurb: 'The classic soft ding-dong' },
  { icon: '🐭', id: 'squeaks', name: 'Cute squeaks', blurb: 'Little rising squeaks' },
  { icon: '👾', id: 'retro', name: 'Retro 8-bit', blurb: 'Bleeps from an old game console' },
  { icon: '🎐', id: 'bells', name: 'Soft bells', blurb: 'Low, ringing and calm' },
  { icon: '👽', id: 'alien', name: 'Alien chatter', blurb: 'A little alien talking to you' },
];
const MOMENTS = [['asking', 'Needs you'], ['done', 'Done'], ['oops', 'Oops'], ['notify', 'Notification']];

const on = document.getElementById('on');
const onLabel = document.getElementById('on-label');
const done = document.getElementById('done');
const vol = document.getElementById('volume');
const volOut = document.getElementById('vol-out');
const packsEl = document.getElementById('packs');
let cur = { muted: false, pack: 'chimes', volume: 0.5, doneSound: true };

function render() {
  on.checked = !cur.muted;
  onLabel.textContent = cur.muted ? 'Off' : 'On';
  done.checked = cur.doneSound !== false;
  document.body.classList.toggle('muted', cur.muted);
  vol.value = Math.round(cur.volume * 100);
  volOut.textContent = vol.value + '%';
  vol.style.setProperty('--fill', vol.value + '%');
  for (const card of packsEl.children) {
    const sel = card.dataset.id === cur.pack;
    card.classList.toggle('sel', sel);
    card.setAttribute('aria-checked', String(sel));
  }
}

for (const p of PACKS) {
  const card = document.createElement('div');
  card.className = 'pack';
  card.dataset.id = p.id;
  card.setAttribute('role', 'radio');
  card.tabIndex = 0;
  card.innerHTML = '<div class="icon" aria-hidden="true"></div><div class="dot"></div><div class="what"><div class="name"></div><div class="blurb"></div></div><div class="plays"></div>';
  card.querySelector('.name').textContent = p.name;
  card.querySelector('.icon').textContent = p.icon;
  card.querySelector('.blurb').textContent = p.blurb;
  const plays = card.querySelector('.plays');
  for (const [m, label] of MOMENTS) {
    const b = document.createElement('button');
    b.className = 'play';
    b.textContent = '▶ ' + label;
    b.title = 'Hear "' + label + '"';
    b.addEventListener('click', (e) => { e.stopPropagation(); window.sounds.preview(p.id, m); });
    plays.append(b);
  }
  const pick = () => {
    if (cur.pack !== p.id) { cur.pack = p.id; window.sounds.set({ pack: p.id }); render(); }
    window.sounds.preview(p.id, 'asking');
  };
  card.addEventListener('click', pick);
  card.addEventListener('keydown', (e) => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); pick(); } });
  packsEl.append(card);
}

done.addEventListener('change', () => {
  cur.doneSound = done.checked; window.sounds.set({ doneSound: cur.doneSound }); render();
  if (cur.doneSound) window.sounds.preview(cur.pack, 'done');
});
on.addEventListener('change', () => { cur.muted = !on.checked; window.sounds.set({ muted: cur.muted }); render(); });
vol.addEventListener('input', () => { cur.volume = vol.value / 100; window.sounds.set({ volume: cur.volume }); render(); });
// a short sample when you let go, so you can hear the new level
vol.addEventListener('change', () => window.sounds.preview(cur.pack, 'notify'));

window.sounds.get().then((s) => { if (s) cur = { ...cur, ...s }; render(); });
render();

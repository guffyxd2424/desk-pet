// Red Panda status pet: main process
// - transparent always-on-top window in the bottom-right corner
// - local HTTP endpoint (127.0.0.1 only) that Claude Code hooks post to
// - watcher for Windows notifications (includes phone notifications mirrored by Phone Link)
const { app, BrowserWindow, Tray, Menu, nativeImage, screen, ipcMain, shell, clipboard, net } = require('electron');
const http = require('http');
const path = require('path');
const fs = require('fs');
const os = require('os');
const { NotificationWatcher, MacNotificationWatcher } = require('./notif-watcher');
const IS_MAC = process.platform === 'darwin';
const hooks = require('./hooks');
const { ActivityWatcher } = require('./activity');
const { Updater } = require('./updater');
const { CalendarWatcher, normalizeUrl } = require('./calendar');

const PORT = 47823;
const CHARACTERS = [['redpanda', 'Red panda'], ['duck', 'Duck'], ['crab', 'Crab'], ['turtle', 'Turtle'], ['rabbit', 'Rabbit'], ['otter', 'Otter'], ['whale', 'Whale'], ['koala', 'Koala']];
const PREVIEWS = {
  idle: ['Idle', ''], thinking: ['Thinking', ''], working: ['Working (running commands)', 'Running npm test'],
  writing: ['Writing (generating)', 'Writing main.js'], reading: ['Reading / searching', 'Reading notes.md'],
  asking: ['Needs your answer', 'Need your answer!'], done: ['Done', 'All done!'], oops: ['Oops (something failed)', 'Oops, that didn\'t work'],
  sleeping: ['Sleeping', ''],
};
const WIN_W = 300;
const WIN_H = 360;

let win = null;
let tray = null;
let watcher = null;
let activity = null;
let updater = null;
let updateOfferedAt = 0;
let userAway = false;
let calendar = null;
let calendarStatus = null;

const settingsPath = () => path.join(app.getPath('userData'), 'pet-settings.json');
let settings = { corner: 'bottom-right', watchNotifications: true, scale: 0.5, muted: false, character: 'redpanda', sleepyAtNight: true, followMe: true, calendarUrls: [], calendarLeadMin: 30, v: 2 };
function loadSettings() {
  try {
    const saved = JSON.parse(fs.readFileSync(settingsPath(), 'utf8'));
    if (!saved.v) delete saved.scale; // older builds defaulted to a bigger panda
    Object.assign(settings, saved, { v: 2 });
  } catch {}
}
function saveSettings() {
  try { fs.writeFileSync(settingsPath(), JSON.stringify(settings, null, 2)); } catch {}
}

// allow software WebGL as a fallback on machines where the GPU is blocklisted
app.commandLine.appendSwitch('enable-unsafe-swiftshader');

if (!app.requestSingleInstanceLock()) { app.quit(); }

function winSize() {
  // keep the window wide enough for readable bubbles; the pet itself scales with the height
  return { w: Math.round(Math.max(210, WIN_W * settings.scale)), h: Math.round(WIN_H * settings.scale) };
}

function clampToScreen(x, y, w, h) {
  const wa = screen.getDisplayNearestPoint({ x: Math.round(x + w / 2), y: Math.round(y + h / 2) }).workArea;
  return {
    x: Math.round(Math.min(Math.max(x, wa.x), wa.x + wa.width - w)),
    y: Math.round(Math.min(Math.max(y, wa.y), wa.y + wa.height - h)),
  };
}

// pin the window to exactly w x h so nothing (dragging, DPI changes) can make it grow
function setFixedBounds(x, y, w, h) {
  win.setMinimumSize(1, 1);
  win.setMaximumSize(10000, 10000);
  win.setBounds({ x, y, width: w, height: h });
  win.setMinimumSize(w, h);
  win.setMaximumSize(w, h);
}

function placeWindow() {
  if (!win) return;
  const { w, h } = winSize();
  if (settings.corner === 'custom' && settings.pos) {
    // pos is where the pet's feet are (bottom-center of the window), so resizing keeps it in place
    const p = clampToScreen(settings.pos.cx - w / 2, settings.pos.by - h, w, h);
    setFixedBounds(p.x, p.y, w, h);
    return;
  }
  const wa = screen.getPrimaryDisplay().workArea;
  const m = 4;
  const x = settings.corner.endsWith('left') ? wa.x + m : wa.x + wa.width - w - m;
  const y = settings.corner.startsWith('top') ? wa.y + m : wa.y + wa.height - h;
  setFixedBounds(x, y, w, h);
}

// ---------- dragging the pet around ----------
let drag = null;
ipcMain.on('drag-start', () => {
  if (!win || drag) return;
  const c = screen.getCursorScreenPoint();
  const [wx, wy] = win.getPosition();
  // On Windows with display scaling (125%, 150%…) setPosition() makes a frameless window creep
  // bigger on every call, so always set the full bounds with the fixed size instead.
  const { w, h } = winSize();
  drag = { ox: c.x - wx, oy: c.y - wy, lastX: c.x, timer: null, w, h };
  drag.timer = setInterval(() => {
    const p = screen.getCursorScreenPoint();
    win.setBounds({ x: Math.round(p.x - drag.ox), y: Math.round(p.y - drag.oy), width: drag.w, height: drag.h });
    send({ type: 'drag', vx: p.x - drag.lastX });
    drag.lastX = p.x;
  }, 16);
});
ipcMain.on('drag-end', () => {
  if (!drag) return;
  clearInterval(drag.timer);
  drag = null;
  const [x, y] = win.getPosition();
  const { w, h } = winSize();
  const p = clampToScreen(x, y, w, h);
  setFixedBounds(p.x, p.y, w, h);
  settings.corner = 'custom';
  settings.pos = { cx: p.x + w / 2, by: p.y + h };
  saveSettings();
});

function createWindow() {
  win = new BrowserWindow({
    width: WIN_W, height: WIN_H,
    transparent: true, frame: false, resizable: false, movable: false,
    skipTaskbar: true, alwaysOnTop: true, hasShadow: false, focusable: false,
    backgroundColor: '#00000000',
    webPreferences: { preload: path.join(__dirname, 'preload.js'), backgroundThrottling: false },
  });
  win.setAlwaysOnTop(true, 'screen-saver');
  win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  // click-through by default; the renderer turns it off while the mouse is over the panda
  win.setIgnoreMouseEvents(true, { forward: true });
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));
  win.webContents.on('did-finish-load', () => send({ type: 'scale', scale: settings.scale }));
  placeWindow();
  screen.on('display-metrics-changed', placeWindow);
}

function send(msg) {
  if (win && !win.isDestroyed()) win.webContents.send('pet', msg);
}

ipcMain.on('mouse-over-pet', (_e, over) => {
  if (win) win.setIgnoreMouseEvents(!over, { forward: true });
});
ipcMain.on('show-menu', () => { if (tray) tray.popUpContextMenu(buildMenu()); });
ipcMain.on('pet-clicked', () => {
  // clicking the pet while the "update ready" bubble is up installs it
  if (updater && updater.ready && Date.now() - updateOfferedAt < 9000) updater.install();
});

function offerUpdate(u) {
  updateOfferedAt = Date.now();
  send({ type: 'notify', app: 'Desk Pet', title: 'New version ' + u.version + '!', body: 'Click me to update' });
  if (userAway) updater.install();
}

// ---------- Claude Code hook events ----------
function short(s, n = 60) {
  s = String(s || '').replace(/\s+/g, ' ').trim();
  return s.length > n ? s.slice(0, n - 1) + '…' : s;
}

function describeTool(name, input = {}) {
  const file = input.file_path || input.path || input.notebook_path;
  const base = file ? path.basename(String(file)) : '';
  switch (name) {
    case 'Bash': case 'PowerShell': return 'Running ' + short(input.description || input.command, 40);
    case 'NotebookEdit': return 'Editing a notebook';
    case 'Read': return base ? 'Reading ' + base : 'Reading';
    case 'Edit': case 'MultiEdit': return base ? 'Editing ' + base : 'Editing';
    case 'Write': return base ? 'Writing ' + base : 'Writing';
    case 'Grep': case 'Glob': return 'Searching';
    case 'WebSearch': return 'Searching the web';
    case 'WebFetch': return 'Reading a web page';
    case 'Task': case 'Agent': return 'Sending a helper';
    case 'TodoWrite': return 'Planning';
    default: return name ? 'Using ' + short(String(name).replace(/^mcp__/, '').replace(/__/g, ' '), 30) : 'Working';
  }
}

// which animation fits the tool Claude is using
function toolState(name = '') {
  if (/^(Write|Edit|MultiEdit|NotebookEdit)$/.test(name)) return 'writing';
  if (/^(Read|Grep|Glob|LS|WebFetch|WebSearch)$/.test(name)) return 'reading';
  return 'working';
}
function looksFailed(r) {
  if (!r) return false;
  if (typeof r === 'string') return /^(error|failed)/i.test(r.trim());
  return r.is_error === true || r.success === false || (typeof r.error === 'string' && r.error.length > 0);
}

function handleHook(ev) {
  const e = ev.hook_event_name || ev.event || '';
  switch (e) {
    case 'SessionStart': return send({ type: 'state', state: 'idle', text: 'Hi! Ready when you are' , ttl: 3000 });
    case 'UserPromptSubmit': return send({ type: 'state', state: 'thinking', text: 'Thinking…' });
    case 'PreToolUse': return send({ type: 'state', state: toolState(ev.tool_name), text: describeTool(ev.tool_name, ev.tool_input) });
    case 'PostToolUse':
      if (looksFailed(ev.tool_response)) return send({ type: 'state', state: 'oops', text: 'Oops, that didn\'t work', ttl: 3500, then: 'thinking' });
      return send({ type: 'state', state: 'thinking', text: 'Thinking…' });
    case 'PostToolUseFailure':
      return send({ type: 'state', state: 'oops', text: 'Oops, that didn\'t work', ttl: 3500, then: 'thinking' });
    case 'PermissionRequest':
      return send({ type: 'state', state: 'asking', text: 'Can I use ' + (ev.tool_name || 'this tool') + '?', alert: true });
    case 'Notification': {
      const msg = ev.message || 'Claude needs you';
      const waiting = /waiting for your input|idle/i.test(msg) || ev.notification_type === 'idle_prompt';
      return send({ type: 'state', state: 'asking', text: waiting ? 'Your turn!' : short(msg, 70), alert: true });
    }
    case 'Stop': case 'SubagentStop':
      if (e === 'SubagentStop') return;
      // stays up until you click the pet or come back to Claude, so you notice it from other tabs
      return send({ type: 'state', state: 'done', text: 'Claude is done! ✓', sticky: true });
    case 'SessionEnd': return send({ type: 'state', state: 'idle' });
    default:
      if (ev.state) return send({ type: 'state', state: ev.state, text: ev.text, ttl: ev.ttl, then: ev.then });
  }
}

function startServer() {
  const server = http.createServer((req, res) => {
    if (req.method === 'GET') { res.end('red panda is here'); return; }
    let body = '';
    req.on('data', (c) => { body += c; if (body.length > 1e6) req.destroy(); });
    req.on('end', () => {
      res.end('ok');
      let ev = {};
      try { ev = JSON.parse(body || '{}'); } catch { ev = {}; }
      // /state/<name> shortcut for scripts: curl -X POST http://127.0.0.1:47823/state/working
      const m = req.url.match(/^\/state\/(\w+)/);
      if (m) ev = { state: m[1], text: ev.text };
      const n = req.url.match(/^\/notify/);
      if (n) return send({ type: 'notify', app: ev.app || 'Message', title: ev.title || '', body: ev.body || '' });
      try { handleHook(ev); } catch (err) { console.error(err); }
    });
  });
  server.on('error', (err) => console.error('server error', err.message));
  server.listen(PORT, '127.0.0.1');
}

// ---------- calendar reminders ----------
const GCAL_HELP = 'https://calendar.google.com/calendar/u/0/r/settings';
const clockTime = (d) => d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });

async function fetchCalendar(url) {
  const res = await net.fetch(url, { cache: 'no-store' });
  if (res.status === 404 || res.status === 401 || res.status === 403) throw new Error('Google no longer accepts that calendar link (was it reset?)');
  if (!res.ok) throw new Error('Calendar answered ' + res.status);
  return res.text();
}

function startCalendar() {
  stopCalendar();
  if (!settings.calendarUrls.length) return;
  calendar = new CalendarWatcher({
    urls: settings.calendarUrls,
    leadMin: settings.calendarLeadMin,
    fetchText: fetchCalendar,
    onStatus: (st) => {
      if (st.error && (!calendarStatus || calendarStatus.error !== st.error)) send({ type: 'state', state: 'oops', text: 'Calendar: ' + short(st.error, 70), ttl: 6000 });
      calendarStatus = st;
    },
    onSoon: (ev, mins) => {
      const body = 'at ' + clockTime(ev.start) + (ev.location ? ' · ' + short(ev.location, 40) : '');
      // stays up for a while (click the pet to dismiss) so you don't miss it
      send({ type: 'notify', app: '📅 In ' + mins + ' min', title: short(ev.title, 60), body, ttl: 5 * 60 * 1000 });
    },
  });
  calendar.start();
}
function stopCalendar() { if (calendar) { calendar.stop(); calendar = null; } calendarStatus = null; }

async function connectCalendarFromClipboard() {
  const url = normalizeUrl(clipboard.readText());
  if (!url) {
    send({ type: 'state', state: 'asking', text: 'Copy your calendar\'s "Secret address in iCal format" first, then pick Paste again', ttl: 9000 });
    return;
  }
  if (settings.calendarUrls.includes(url)) { send({ type: 'state', state: 'idle', text: 'That calendar is already connected', ttl: 4000 }); return; }
  send({ type: 'state', state: 'reading', text: 'Checking your calendar…' });
  try {
    const text = await fetchCalendar(url);
    if (!/BEGIN:VCALENDAR/i.test(text)) throw new Error('That link is not a calendar');
  } catch (e) {
    send({ type: 'state', state: 'oops', text: 'Could not read that calendar: ' + short(e.message, 60), ttl: 7000 });
    return;
  }
  settings.calendarUrls.push(url);
  saveSettings();
  startCalendar();
  send({ type: 'state', state: 'done', text: 'Calendar connected! I\'ll tell you ' + settings.calendarLeadMin + ' min before things start', ttl: 6000 });
}

function calendarMenu() {
  const n = settings.calendarUrls.length;
  const next = calendarStatus && calendarStatus.next;
  const lead = (m) => ({ label: m + ' minutes before', type: 'radio', checked: settings.calendarLeadMin === m, click: () => { settings.calendarLeadMin = m; saveSettings(); startCalendar(); } });
  return [
    { label: n ? n + (n === 1 ? ' calendar' : ' calendars') + ' connected' + (calendarStatus && calendarStatus.error ? ' (can\'t reach it right now)' : ' ✓') : 'Not connected', enabled: false },
    ...(next ? [{ label: 'Next: ' + short(next.title, 40) + ' at ' + clockTime(next.start), enabled: false }] : []),
    { type: 'separator' },
    { label: 'Find my calendar link (opens Google Calendar settings)', click: () => shell.openExternal(GCAL_HELP) },
    { label: n ? 'Add another calendar (paste link)' : 'Connect (paste calendar link)', click: connectCalendarFromClipboard },
    { label: 'Remind me', submenu: [lead(10), lead(15), lead(30), lead(60)] },
    { label: 'Disconnect calendars', enabled: n > 0, click: () => { settings.calendarUrls = []; saveSettings(); stopCalendar(); send({ type: 'state', state: 'idle', text: 'Calendar disconnected', ttl: 3000 }); } },
  ];
}

// ---------- "How your pet reacts" guide ----------
let guideWin = null;
function openGuide() {
  if (guideWin && !guideWin.isDestroyed()) { guideWin.show(); guideWin.focus(); return; }
  guideWin = new BrowserWindow({
    width: 1000, height: 720, minWidth: 720, minHeight: 520,
    title: 'How your pet reacts', backgroundColor: '#fbf3e8', autoHideMenuBar: true, show: false,
    icon: path.join(__dirname, 'assets', 'icon.png'),
    webPreferences: { contextIsolation: true, sandbox: true },
  });
  guideWin.setMenu(null);
  guideWin.loadFile(path.join(__dirname, 'renderer', 'guide.html'), {
    query: { char: settings.character, muted: settings.muted ? '1' : '0', platform: process.platform },
  });
  guideWin.once('ready-to-show', () => guideWin.show());
  guideWin.on('closed', () => { guideWin = null; });
  // links (none today) open in the browser, never inside the guide
  guideWin.webContents.setWindowOpenHandler(({ url }) => { shell.openExternal(url); return { action: 'deny' }; });
}

// ---------- tray ----------
function trayIcon() {
  const img = nativeImage.createFromPath(path.join(__dirname, 'assets', 'tray.png'));
  return IS_MAC ? img.resize({ width: 18, height: 18 }) : img;
}

function buildMenu() {
  const corner = (c, label) => ({ label, type: settings.corner === 'custom' ? 'normal' : 'radio', checked: settings.corner === c, click: () => { settings.corner = c; saveSettings(); placeWindow(); } });
  const size = (s, label) => ({ label, type: 'radio', checked: settings.scale === s, click: () => { settings.scale = s; saveSettings(); placeWindow(); send({ type: 'scale', scale: s }); } });
  const hookState = hooks.status();
  return Menu.buildFromTemplate([
    { label: 'Desk Pet', enabled: false },
    { label: 'How your pet reacts…', click: openGuide },
    { type: 'separator' },
    { label: hookState.installed ? 'Claude Code hooks: installed ✓' : 'Connect to Claude Code (install hooks)', click: () => {
        const r = hooks.install(PORT);
        send({ type: 'state', state: r.ok ? 'done' : 'asking', text: r.ok ? 'Connected to Claude Code!' : 'Could not install hooks: ' + r.error, ttl: 5000 });
      } },
    { label: 'Remove Claude Code hooks', enabled: hookState.installed, click: () => { hooks.uninstall(); send({ type: 'state', state: 'idle', text: 'Hooks removed', ttl: 3000 }); } },
    { label: IS_MAC ? 'Show Mac and iPhone notifications' : 'Show Windows and phone notifications', type: 'checkbox', checked: settings.watchNotifications, click: (mi) => {
        settings.watchNotifications = mi.checked; saveSettings();
        mi.checked ? startWatcher() : stopWatcher();
      } },
    { label: 'Google Calendar reminders', submenu: calendarMenu() },
    { label: 'Character', submenu: CHARACTERS.map(([id, label]) => ({ label, type: 'radio', checked: settings.character === id, click: () => { settings.character = id; saveSettings(); send({ type: 'character', id }); send({ type: 'state', state: 'done', text: 'Hi, I\'m your ' + label.toLowerCase() + '!', ttl: 3000 }); } })) },
    { label: 'Work along with me (follow my apps)', type: 'checkbox', checked: settings.followMe, click: (mi) => {
        settings.followMe = mi.checked; saveSettings();
        mi.checked ? startActivity() : stopActivity();
      } },
    { label: 'Sleepy at night (10 PM – 6 AM)', type: 'checkbox', checked: settings.sleepyAtNight, click: (mi) => { settings.sleepyAtNight = mi.checked; saveSettings(); send({ type: 'night', enabled: mi.checked }); } },
    { label: 'Sound', type: 'checkbox', checked: !settings.muted, click: (mi) => { settings.muted = !mi.checked; saveSettings(); send({ type: 'muted', muted: settings.muted }); } },
    { type: 'separator' },
    { label: settings.corner === 'custom' ? 'Move to corner' : 'Corner', submenu: [corner('bottom-right', 'Bottom right'), corner('bottom-left', 'Bottom left'), corner('top-right', 'Top right'), corner('top-left', 'Top left')] },
    { label: 'Size', submenu: [size(0.4, 'Small'), size(0.5, 'Medium'), size(0.75, 'Large'), size(1, 'Extra large')] },
    { label: 'Preview animations', submenu: Object.entries(PREVIEWS).map(([s, [label, text]]) => ({ label, click: () => send({ type: 'state', state: s, text, ttl: 6000, alert: s === 'asking' }) }))
        .concat([{ label: 'notification', click: () => send({ type: 'notify', app: 'Phone', title: 'Mom', body: 'Dinner at 7?' }) },
          { label: 'calendar reminder', click: () => send({ type: 'notify', app: '📅 In 30 min', title: 'Team standup', body: 'at 10:00 AM', ttl: 20000 }) }]) },
    { label: IS_MAC ? 'Start at login' : 'Start with Windows', type: 'checkbox', checked: app.getLoginItemSettings().openAtLogin, click: (mi) => app.setLoginItemSettings({ openAtLogin: mi.checked }) },
    updater && updater.ready
      ? { label: 'Install update (' + updater.ready.version + ')', click: () => updater.install() }
      : { label: 'Check for updates', enabled: !!(updater && updater.enabled), click: () => updater.check(true) },
    { label: 'Version ' + app.getVersion(), enabled: false },
    ...(IS_MAC ? [{ label: 'Allow notifications (Full Disk Access)…', click: () => shell.openExternal('x-apple.systempreferences:com.apple.preference.security?Privacy_AllFiles') }] : []),
    { label: 'Open settings folder', click: () => shell.openPath(app.getPath('userData')) },
    { type: 'separator' },
    { label: 'Quit', click: () => app.quit() },
  ]);
}

function createTray() {
  tray = new Tray(trayIcon());
  tray.setToolTip('Desk Pet');
  tray.on('click', () => tray.popUpContextMenu(buildMenu()));
  tray.on('right-click', () => tray.popUpContextMenu(buildMenu()));
}

// ---------- notifications ----------
function startWatcher() {
  if (watcher) return;
  const onNote = (n) => {
    // the Claude desktop app's "response finished" notifications count as Claude being done
    // same for claude.ai in a browser (Chrome, Edge…): its notifications mention claude.ai
    const fromBrowser = /^(Chrome|Edge|Firefox|Brave|Opera|Arc|Vivaldi|Safari)$/i.test(n.app) && /claude\.ai|\bclaude\b/i.test((n.title || '') + ' ' + (n.body || ''));
    if (n.app === 'Claude' || fromBrowser) return send({ type: 'state', state: 'done', text: 'Claude is done! ✓', sticky: true });
    send({ type: 'notify', ...n });
  };
  const onErr = (err) => {
    console.error('[notif]', err);
    if (err === 'needs-full-disk-access') send({ type: 'state', state: 'asking', text: 'To show notifications, allow Desk Pet in Full Disk Access (right-click me)', ttl: 9000 });
  };
  if (process.platform === 'win32') watcher = new NotificationWatcher(onNote, onErr);
  else if (IS_MAC) watcher = new MacNotificationWatcher(onNote, onErr);
  else return;
  watcher.start();
}
function startActivity() {
  if (activity) return;
  activity = new ActivityWatcher((a) => {
    userAway = a.mode === 'away';
    send({ type: 'activity', ...a });
    // install a waiting update quietly while you're away from the computer
    if (userAway && updater && updater.ready) updater.install();
  });
  activity.start();
}
function stopActivity() {
  if (activity) { activity.stop(); activity = null; }
  send({ type: 'activity', mode: 'off', label: '' });
}
function stopWatcher() { if (watcher) { watcher.stop(); watcher = null; } }

app.whenReady().then(() => {
  loadSettings();
  if (process.platform === 'win32') app.setAppUserModelId('DeskPet');
  if (IS_MAC && app.dock) app.dock.hide();
  createWindow();
  createTray();
  startServer();
  if (settings.watchNotifications) startWatcher();
  // after the hello bubble, so a reminder that's already due isn't hidden by it
  win.webContents.once('did-finish-load', () => setTimeout(startCalendar, 4000));
  updater = new Updater({ onReady: offerUpdate, onStatus: (text) => send({ type: 'state', state: 'idle', text, ttl: 4000 }) });
  updater.start();
  if (settings.followMe) win.webContents.once('did-finish-load', () => setTimeout(startActivity, 1500));
  win.webContents.once('did-finish-load', () => {
    send({ type: 'muted', muted: settings.muted });
    send({ type: 'character', id: settings.character });
    send({ type: 'night', enabled: settings.sleepyAtNight });
    const st = hooks.status();
    send({ type: 'state', state: 'done', text: st.installed ? 'Hello!' : 'Hi! Right-click me to pick a character and connect Claude Code', ttl: st.installed ? 3000 : 9000 });
  });
});

app.on('window-all-closed', (e) => e.preventDefault());
app.on('before-quit', () => { stopWatcher(); stopCalendar(); if (activity) activity.stop(); });

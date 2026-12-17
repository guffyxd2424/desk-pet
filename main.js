// Red Panda status pet: main process
// - transparent always-on-top window in the bottom-right corner
// - local HTTP endpoint (127.0.0.1 only) that Claude Code hooks post to
// - watcher for Windows notifications (includes phone notifications mirrored by Phone Link)
const { app, BrowserWindow, Tray, Menu, nativeImage, screen, ipcMain, shell, clipboard, net, dialog, powerMonitor, globalShortcut } = require('electron');
const http = require('http');
const path = require('path');
const fs = require('fs');
const os = require('os');
const { NotificationWatcher, MacNotificationWatcher } = require('./notif-watcher');
const IS_MAC = process.platform === 'darwin';
const hooks = require('./hooks');
const { ActivityWatcher } = require('./activity');
const { Updater } = require('./updater');
const { normalizeUrl, googleIcalUrl } = require('./calendar');
const { TodoHub } = require('./todo');
const sheets = require('./sheets');
const { Pomodoro, PRESETS, CHOICES } = require('./pomodoro');

const PORT = 47823;
const CHARACTERS = [['redpanda', 'Red panda'], ['duck', 'Duck'], ['crab', 'Crab'], ['turtle', 'Turtle'], ['rabbit', 'Rabbit'], ['otter', 'Otter'], ['whale', 'Whale'], ['koala', 'Koala']];
const PREVIEWS = {
  idle: ['Idle', ''], thinking: ['Thinking', ''], working: ['Working (running commands)', 'Running npm test'],
  writing: ['Writing (generating)', 'Writing main.js'], reading: ['Reading / searching', 'Reading notes.md'],
  asking: ['Needs your answer', 'Need your answer!'], done: ['Done', 'All done!'], oops: ['Oops (something failed)', 'Oops, that didn\'t work'],
  sleeping: ['Sleeping', ''], stretching: ['Stretching (Pomodoro break)', ''],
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
let todo = null;
let todoError = '';
let pomo = null;

const settingsPath = () => path.join(app.getPath('userData'), 'pet-settings.json');
let settings = { corner: 'bottom-right', watchNotifications: true, scale: 0.5, muted: false, soundPack: 'chimes', volume: 0.5, doneSound: true, character: 'redpanda', sleepyAtNight: true, followMe: true, calendarUrls: [], calendarLeadMin: 30, todoSources: [], todoMarks: {}, todoReminded: {}, v: 2 };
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
    // Mac: let the first click on the (never active) pet window reach the page
    acceptFirstMouse: true,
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
ipcMain.on('show-menu', () => {
  // Mac: the tray's menu only opens up in the menu bar, so pop the menu up right where the pointer is
  if (IS_MAC) { if (win && !win.isDestroyed()) buildMenu().popup({ window: win }); }
  else if (tray) tray.popUpContextMenu(buildMenu());
});
ipcMain.on('pet-clicked', (_e, petState) => {
  // clicking the pet while the "update ready" bubble is up installs it
  if (updater && updater.ready && Date.now() - updateOfferedAt < 9000) return updater.install();
  // a click on a calm pet shows (or hides) today's list, once something is linked
  // a break is over and the pet is waiting: a click starts the next focus round
  if (pomo && pomo.phase === 'ready') return pomo.start();
  if (todo && todo.sources().length && (petState === 'idle' || petState === 'sleeping')) toggleAgenda();
});
// the ring above the pet's head: a click pauses or resumes (or starts the next round)
ipcMain.on('pomo-ring', () => { if (pomo) pomo.toggle(); });
// "Done with this task?" at the end of a focus round
ipcMain.on('pomo-answer', (_e, key, done) => {
  if (!done || !todo || typeof key !== 'string') return;
  const it = todo.items().find((x) => x.key === key || x.keys.includes(key));
  if (it && !it.mark) todo.mark(key);
  send({ type: 'state', state: 'done', text: 'Ticked off! ✓', ttl: 3000, source: 'user' });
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

// ---------- to-do list: Google Calendar, Google Sheets and Excel ----------
const GCAL_HELP = 'https://calendar.google.com/calendar/u/0/r/settings';
const GSHEETS_HOME = 'https://docs.google.com/spreadsheets/';
const clockTime = (d) => d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
const todayKey = () => sheets.dayKey(new Date());

async function fetchCalendar(url) {
  const res = await net.fetch(url, { cache: 'no-store' });
  if (res.status === 404 || res.status === 401 || res.status === 403) throw new Error(/\/public\//.test(url) ? 'That calendar isn\'t public. Use its "Secret address in iCal format" from Google Calendar settings instead' : 'Google no longer accepts that calendar link (was it reset?)');
  if (!res.ok) throw new Error('Calendar answered ' + res.status);
  return res.text();
}

function fileNameFrom(res) {
  const cd = res.headers.get('content-disposition') || '';
  let m = cd.match(/filename\*=UTF-8''([^;]+)/i);
  let name = m ? decodeURIComponent(m[1]) : (m = cd.match(/filename="?([^";]+)"?/i)) ? m[1] : '';
  return name.replace(/\.(xlsx|xls|csv)$/i, '').trim();
}

// downloads a shared spreadsheet link, trying the right download addresses for Google and OneDrive
async function fetchLink(url, kind = sheets.linkKind(url)) {
  let problem = '';
  for (const u of sheets.downloadUrls(url)) {
    try {
      const res = await net.fetch(u, { cache: 'no-store', redirect: 'follow' });
      if (!res.ok) { problem = problem || 'status ' + res.status; continue; }
      const buffer = Buffer.from(await res.arrayBuffer());
      if (buffer.length > 30e6) throw new Error('That file is too big (over 30 MB)');
      if (!sheets.isZip(buffer) && /^\s*<(!doctype|html)/i.test(buffer.slice(0, 300).toString('utf8'))) { problem = 'web page'; continue; }
      return { buffer, filename: fileNameFrom(res) };
    } catch (e) { if (/too big/.test(e.message)) throw e; problem = problem || e.message; }
  }
  if (kind === 'gsheet') throw new Error('Google won\'t share that sheet. In Google Sheets use File › Share › Publish to web, then copy that link');
  if (kind === 'onedrive' || kind === 'sharepoint') throw new Error('OneDrive won\'t share that file. Set the link to "Anyone with the link can view", or use Choose Excel file and pick it from your OneDrive folder');
  throw new Error('Could not download that link (' + problem + ')');
}

// reminders that arrive together are shown one after another
const remindQueue = [];
let remindBusyUntil = 0;
// While you focus (and "Hold reminders while I focus" is on), reminders wait for your break, except
// things that start within SOON_MS: those still come straight away.
const SOON_MS = 10 * 60 * 1000;
const heldReminders = [];
const holding = () => !!(pomo && pomo.focusing && pomo.cfg.dnd);
function remind(n) {
  if (holding() && !(n.start && n.start - Date.now() <= SOON_MS)) { heldReminders.push(n); return; }
  remindQueue.push(n); pumpReminders();
}
// a held reminder's "In 30 min" is out of date by the time it shows
function freshReminder(n) {
  if (!n.start) return n;
  const mins = Math.round((n.start - Date.now()) / 60000);
  const icon = (n.app || '').split(' ')[0];
  return { ...n, app: icon + (mins > 0 ? ' In ' + mins + ' min' : mins === 0 ? ' Now' : ' Started ' + -mins + ' min ago') };
}
function releaseReminders(all) {
  for (let i = 0; i < heldReminders.length; i++) {
    const n = heldReminders[i];
    if (all || (n.start && n.start - Date.now() <= SOON_MS)) { remindQueue.push(freshReminder(n)); heldReminders.splice(i--, 1); }
  }
  pumpReminders();
}
function pumpReminders() {
  if (!remindQueue.length) return;
  const wait = remindBusyUntil - Date.now();
  if (wait > 0) { setTimeout(pumpReminders, wait + 50); return; }
  const n = freshReminder(remindQueue.shift());
  send({ type: 'notify', ...n });
  remindBusyUntil = Date.now() + 12000;
  if (remindQueue.length) setTimeout(pumpReminders, 12050);
}

function broadcastTodo() {
  if (!todo) return;
  const snap = todo.snapshot();
  for (const w of [agendaWin, todoWin]) if (w && !w.isDestroyed()) w.webContents.send('todo:update', snap);
}

async function startTodo() {
  if (!todo) {
    todo = new TodoHub({
      settings, save: saveSettings, fetchLink, fetchText: fetchCalendar,
      onChange: broadcastTodo,
      onRemind: remind,
      onError: (text) => {
        if (text && text !== todoError) send({ type: 'state', state: 'oops', text: short(text, 80), ttl: 7000 });
        todoError = text;
      },
      isAway: () => userAway,
    });
  }
  todo.start();
  await todo.firstLoad;
  // the list for today when the pet starts
  if (todo.sources().length) autoAgenda(true);
}
function stopTodo() { if (todo) todo.stop(); }

// a pasted link: a Google Calendar, a published Google Sheet, or an Excel file on OneDrive
async function addLink(text) {
  const url = googleIcalUrl(normalizeUrl(text));
  if (!url) return { ok: false, message: 'That doesn\'t look like a link. Copy the whole address and paste it again.' };
  if (settings.calendarUrls.includes(url) || settings.todoSources.some((s) => s.url === url)) return { ok: false, message: 'That link is already added.' };
  let kind = sheets.linkKind(url);
  try {
    if (kind === 'calendar' || !kind) {
      // unknown links: a calendar if it looks like one, otherwise a spreadsheet
      const text = kind ? await fetchCalendar(url) : await fetchCalendar(url).catch(() => '');
      if (/BEGIN:VCALENDAR/i.test(text)) {
        settings.calendarUrls.push(url);
        saveSettings();
        await todo.refreshAll();
        return { ok: true, message: 'Calendar added! I\'ll remind you ' + settings.calendarLeadMin + ' min before things start.' };
      }
      if (kind) throw new Error('That isn\'t your calendar\'s iCal address. In Google Calendar open Settings, click your calendar, scroll to "Integrate calendar" and copy "Secret address in iCal format"');
      kind = 'link';
    }
    const { buffer, filename } = await fetchLink(url, kind);
    const tabs = await sheets.parseFile(buffer, url);
    const name = filename || (kind === 'gsheet' ? 'Google Sheet' : 'Excel file');
    const src = { id: 'link:' + Date.now().toString(36), kind, url, name };
    settings.todoSources.push(src);
    saveSettings();
    await todo.refreshAll();
    return { ok: true, message: describeAdded(src, tabs) };
  } catch (e) {
    return { ok: false, message: e.message || String(e) };
  }
}

async function addFile(parent) {
  const r = await dialog.showOpenDialog(parent, {
    title: 'Choose an Excel file', properties: ['openFile'],
    filters: [{ name: 'Spreadsheets', extensions: ['xlsx', 'xlsm', 'csv'] }],
  });
  if (r.canceled || !r.filePaths[0]) return { ok: false, message: '' };
  const file = r.filePaths[0];
  if (settings.todoSources.some((s) => s.path === file)) return { ok: false, message: 'That file is already added.' };
  try {
    const tabs = await sheets.parseFile(fs.readFileSync(file), file);
    const src = { id: 'file:' + Date.now().toString(36), kind: 'file', path: file, name: path.basename(file).replace(/\.(xlsx|xlsm|csv)$/i, '') };
    settings.todoSources.push(src);
    saveSettings();
    await todo.refreshAll();
    return { ok: true, message: describeAdded(src, tabs) + ' I\'ll notice whenever you save it.' };
  } catch (e) {
    return { ok: false, message: 'Could not read that file: ' + (e.code === 'EBUSY' ? 'it is busy, try again in a moment' : e.message) };
  }
}

function describeAdded(src, tabs) {
  const snap = todo.snapshot();
  const s = snap.sources.find((x) => x.id === src.id);
  const noDates = s.tabs.filter((t) => t.cols.date < 0).map((t) => t.name);
  let msg = 'Added "' + src.name + '" (' + tabs.length + (tabs.length === 1 ? ' tab' : ' tabs') + '). ' + s.count + (s.count === 1 ? ' item' : ' items') + ' for today and tomorrow.';
  if (s.unsure) msg += ' I guessed which columns to use, please check them below.';
  if (noDates.length === s.tabs.length) msg += ' I couldn\'t find a date column, pick it below.';
  return msg;
}

function removeSource(id) {
  if (id.startsWith('cal:')) settings.calendarUrls = settings.calendarUrls.filter((u) => 'cal:' + u !== id);
  else settings.todoSources = settings.todoSources.filter((s) => s.id !== id);
  saveSettings();
  if (todo) { todo.cache.delete(id); broadcastTodo(); }
}

function setColumns(id, tab, cols) {
  const src = settings.todoSources.find((s) => s.id === id);
  if (!src) return;
  src.cols = src.cols || {};
  if (cols) src.cols[tab] = cols; else delete src.cols[tab];
  saveSettings();
  broadcastTodo();
}

// ---------- today's list: a little card above the pet ----------
const AGENDA_W = 270;
let agendaWin = null;
let agendaH = 120;
let agendaHideTimer = null;
let agendaHover = false;

function placeAgenda() {
  if (!agendaWin || agendaWin.isDestroyed() || !win) return;
  const b = win.getBounds();
  const wa = screen.getDisplayNearestPoint({ x: b.x + b.width / 2, y: b.y + b.height / 2 }).workArea;
  const x = Math.round(Math.min(Math.max(b.x + b.width / 2 - AGENDA_W / 2, wa.x + 4), wa.x + wa.width - AGENDA_W - 4));
  const above = b.y + 6 - agendaH;
  const y = Math.round(above >= wa.y ? above : Math.min(b.y + b.height - 6, wa.y + wa.height - agendaH));
  agendaWin.setBounds({ x, y, width: AGENDA_W, height: agendaH });
}

function showAgenda(ms = 20000) {
  if (!todo) return;
  if (!agendaWin || agendaWin.isDestroyed()) {
    agendaWin = new BrowserWindow({
      width: AGENDA_W, height: agendaH, show: false,
      transparent: true, frame: false, resizable: false, movable: false, skipTaskbar: true,
      alwaysOnTop: true, hasShadow: false, focusable: false, backgroundColor: '#00000000',
      webPreferences: { preload: path.join(__dirname, 'todo-preload.js'), contextIsolation: true, sandbox: true },
    });
    agendaWin.setAlwaysOnTop(true, 'screen-saver');
    agendaWin.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
    agendaWin.loadFile(path.join(__dirname, 'renderer', 'agenda.html'));
    agendaWin.on('closed', () => { agendaWin = null; });
    agendaWin.webContents.once('did-finish-load', () => { broadcastTodo(); placeAgenda(); agendaWin.showInactive(); });
  } else {
    broadcastTodo();
    placeAgenda();
    agendaWin.showInactive();
  }
  clearTimeout(agendaHideTimer);
  const snap = todo.snapshot();
  const empty = !snap.today.length && !snap.overdue.length;
  agendaHideTimer = setTimeout(hideAgendaUnlessHovered, empty ? 8000 : ms);
}
function hideAgendaUnlessHovered() {
  if (agendaHover) { agendaHideTimer = setTimeout(hideAgendaUnlessHovered, 3000); return; }
  hideAgenda();
}
function hideAgenda() { clearTimeout(agendaHideTimer); if (agendaWin && !agendaWin.isDestroyed()) agendaWin.hide(); }
function toggleAgenda() { if (agendaWin && !agendaWin.isDestroyed() && agendaWin.isVisible()) hideAgenda(); else { todo.freshen(); showAgenda(); } }

// on start, and the first time each day the computer wakes or you come back to it
function autoAgenda(force = false) {
  if (!todo || !todo.sources().length || userAway) return;
  if (new Date().getHours() < 5 && !force) return;
  if (!force && settings.lastAgendaDay === todayKey()) return;
  settings.lastAgendaDay = todayKey();
  saveSettings();
  showAgenda();
}

// ---------- the to-do window ----------
let todoWin = null;
function openTodoWindow() {
  hideAgenda();
  if (todo) todo.freshen();
  if (todoWin && !todoWin.isDestroyed()) { todoWin.show(); todoWin.focus(); return; }
  todoWin = new BrowserWindow({
    width: 460, height: 680, minWidth: 380, minHeight: 420,
    title: 'To-do list', backgroundColor: '#fbf3e8', autoHideMenuBar: true, show: false,
    icon: path.join(__dirname, 'assets', 'icon.png'),
    webPreferences: { preload: path.join(__dirname, 'todo-preload.js'), contextIsolation: true, sandbox: true },
  });
  todoWin.setMenu(null);
  todoWin.loadFile(path.join(__dirname, 'renderer', 'todo.html'));
  todoWin.once('ready-to-show', () => todoWin.show());
  todoWin.on('closed', () => { todoWin = null; });
  todoWin.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  todoWin.webContents.on('will-navigate', (e) => e.preventDefault());
}

const fromOurWindows = (e) => [agendaWin, todoWin].some((w) => w && !w.isDestroyed() && e.sender === w.webContents);
ipcMain.handle('todo:get', (e) => (fromOurWindows(e) && todo ? todo.snapshot() : null));
ipcMain.handle('todo:add-link', (e, text) => (fromOurWindows(e) && todo ? addLink(String(text || '')) : null));
ipcMain.handle('todo:add-file', (e) => (fromOurWindows(e) && todo ? addFile(todoWin) : null));
ipcMain.on('todo:remove', (e, id) => { if (fromOurWindows(e)) removeSource(String(id)); });
ipcMain.on('todo:set-cols', (e, id, tab, cols) => { if (fromOurWindows(e)) setColumns(String(id), String(tab), cols); });
ipcMain.on('todo:mark', (e, key) => { if (fromOurWindows(e) && todo) todo.mark(String(key)); });
ipcMain.on('todo:unhide-all', (e) => { if (fromOurWindows(e) && todo) todo.unhideAll(); });
ipcMain.on('todo:set-lead', (e, m) => { if (fromOurWindows(e) && [10, 15, 30, 60].includes(m)) { settings.calendarLeadMin = m; saveSettings(); broadcastTodo(); } });
ipcMain.on('todo:open', (e) => { if (fromOurWindows(e)) openTodoWindow(); });
ipcMain.handle('todo:refresh', async (e) => { if (!fromOurWindows(e) || !todo) return; const p = todo.refreshNow(); broadcastTodo(); await p; });
ipcMain.on('todo:help', (e, which) => { if (fromOurWindows(e)) shell.openExternal(which === 'calendar' ? GCAL_HELP : GSHEETS_HOME); });
ipcMain.on('agenda:close', (e) => { if (fromOurWindows(e)) hideAgenda(); });
ipcMain.on('agenda:hover', (e, on) => { if (fromOurWindows(e)) agendaHover = !!on; });
ipcMain.on('agenda:size', (e, h) => {
  if (!fromOurWindows(e)) return;
  agendaH = Math.max(60, Math.min(420, Math.round(+h || 120)));
  placeAgenda();
});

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
    query: { char: settings.character, muted: settings.muted ? '1' : '0', pack: settings.soundPack, volume: String(settings.volume), doneSound: settings.doneSound ? '1' : '0', platform: process.platform },
  });
  guideWin.once('ready-to-show', () => guideWin.show());
  guideWin.on('closed', () => { guideWin = null; });
  // links (none today) open in the browser, never inside the guide
  guideWin.webContents.setWindowOpenHandler(({ url }) => { shell.openExternal(url); return { action: 'deny' }; });
}

// ---------- Sound window: on/off, volume, sound pack ----------
const SOUND_PACKS = [['chimes', 'Chimes'], ['squeaks', 'Cute squeaks'], ['retro', 'Retro 8-bit'], ['bells', 'Soft bells'], ['alien', 'Alien chatter']];
let soundWin = null;
function sendSound() { send({ type: 'sound', pack: settings.soundPack, volume: settings.volume, doneSound: settings.doneSound }); }
function setSoundSettings(patch) {
  if (typeof patch.muted === 'boolean') { settings.muted = patch.muted; send({ type: 'muted', muted: settings.muted }); }
  if (SOUND_PACKS.some(([id]) => id === patch.pack)) settings.soundPack = patch.pack;
  if (typeof patch.doneSound === 'boolean') settings.doneSound = patch.doneSound;
  if (typeof patch.volume === 'number' && isFinite(patch.volume)) settings.volume = Math.round(Math.max(0, Math.min(1, patch.volume)) * 100) / 100;
  saveSettings();
  sendSound();
}
function openSoundWindow() {
  if (soundWin && !soundWin.isDestroyed()) { soundWin.show(); soundWin.focus(); return; }
  soundWin = new BrowserWindow({
    width: 440, height: 800, minWidth: 380, minHeight: 480,
    title: 'Sound', backgroundColor: '#fbf8ef', autoHideMenuBar: true, show: false,
    icon: path.join(__dirname, 'assets', 'icon.png'),
    webPreferences: { preload: path.join(__dirname, 'sounds-preload.js'), contextIsolation: true, sandbox: true },
  });
  soundWin.setMenu(null);
  soundWin.loadFile(path.join(__dirname, 'renderer', 'sounds.html'));
  soundWin.once('ready-to-show', () => soundWin.show());
  soundWin.on('closed', () => { soundWin = null; });
  soundWin.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  soundWin.webContents.on('will-navigate', (e) => e.preventDefault());
}
const fromSoundWin = (e) => soundWin && !soundWin.isDestroyed() && e.sender === soundWin.webContents;
ipcMain.handle('sound:get', (e) => (fromSoundWin(e) ? { muted: settings.muted, pack: settings.soundPack, volume: settings.volume, doneSound: settings.doneSound } : null));
ipcMain.on('sound:set', (e, patch) => { if (fromSoundWin(e) && patch && typeof patch === 'object') setSoundSettings(patch); });
ipcMain.on('sound:preview', (e, pack, moment) => {
  if (!fromSoundWin(e) || !SOUND_PACKS.some(([id]) => id === pack) || !['asking', 'oops', 'notify', 'done'].includes(moment)) return;
  send({ type: 'playSound', pack, moment });
});

// ---------- Pomodoro timer ----------
const POMO_KEY = 'CommandOrControl+Alt+P';
const POMO_KEY_LABEL = IS_MAC ? '⌘⌥P' : 'Ctrl+Alt+P';
const mmss = (ms) => { const s = Math.ceil(ms / 1000); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
function sendPomo(st = pomo.status()) { send({ type: 'pomo', ...st, dnd: holding() }); }
function startPomodoro() {
  pomo = new Pomodoro({
    settings, save: saveSettings,
    onChange: (st) => { sendPomo(st); if (!holding()) releaseReminders(true); },
    onEvent: (name, st) => send({ type: 'pomoEvent', name, status: { ...st, short: settings.pomo.short, long: settings.pomo.long, focus: settings.pomo.focus } }),
  });
  // meetings starting soon get through even while you focus
  setInterval(() => { if (heldReminders.length) releaseReminders(!holding()); }, 15000);
  try { if (!globalShortcut.register(POMO_KEY, () => pomo.toggle())) console.error('[pomo] shortcut is taken'); } catch (e) { console.error('[pomo]', e.message); }
}
// today's things that aren't crossed out yet, to pick one to focus on
function pomoTasks() {
  if (!todo || !todo.sources().length) return [];
  const s = todo.snapshot();
  return [...s.overdue, ...s.today].filter((it) => !it.mark).slice(0, 12);
}
function pomoMenu() {
  const st = pomo.status();
  const c = settings.pomo;
  const lengths = (k, label, unit) => ({ label: label + ': ' + c[k] + unit, submenu: CHOICES[k].map((v) => ({ label: v + unit, type: 'radio', checked: c[k] === v, click: () => pomo.setLengths({ [k]: v }) })) });
  const preset = pomo.preset();
  const items = [];
  const taskItems = pomoTasks().map((it) => ({ label: short(it.title, 40) + (it.start ? '  ' + clockTime(new Date(it.start)) : ''), click: () => pomo.start({ key: it.key, title: it.title }) }));
  if (st.phase === 'idle' || st.phase === 'ready') {
    items.push({ label: (st.phase === 'ready' ? 'Start next round' : 'Start focus') + ' (' + c.focus + ' min)', accelerator: POMO_KEY, registerAccelerator: false, click: () => pomo.start(st.phase === 'ready' ? undefined : null) });
    items.push({ label: 'Focus on a to-do', enabled: taskItems.length > 0, submenu: taskItems.length ? taskItems : [{ label: 'Nothing left for today', enabled: false }] });
    if (st.phase === 'ready') items.push({ label: 'Stop the timer', click: () => pomo.stop() });
  } else {
    const what = st.phase === 'focus' ? '🍅 Focus' : st.phase === 'long' ? '☕ Long break' : '☕ Break';
    items.push({ label: what + ' · ' + mmss(st.left) + ' left' + (st.paused ? ' (paused)' : '') + ' · round ' + st.round + ' of ' + st.rounds, enabled: false });
    if (st.task) items.push({ label: 'On: ' + short(st.task.title, 40), enabled: false });
    items.push(st.paused ? { label: 'Resume', accelerator: POMO_KEY, registerAccelerator: false, click: () => pomo.resume() } : { label: 'Pause', accelerator: POMO_KEY, registerAccelerator: false, click: () => pomo.pause() });
    items.push({ label: st.phase === 'focus' ? 'Skip to break' : 'Skip break', click: () => pomo.skip() });
    items.push({ label: 'Stop the timer', click: () => pomo.stop() });
  }
  items.push({ type: 'separator' });
  items.push({ label: 'Today: ' + (st.today ? '🍅'.repeat(Math.min(st.today, 8)) + (st.today > 8 ? ' ' + st.today : '') : 'no tomatoes yet') + (st.streak > 1 ? ' · ' + st.streak + '-day streak 🔥' : ''), enabled: false });
  items.push({ type: 'separator' });
  items.push({ label: 'Timer lengths', submenu: [
    ...PRESETS.map(([id, label, v]) => ({ label, type: 'radio', checked: preset === id, click: () => pomo.setLengths(v) })),
    { label: 'Custom', type: 'radio', checked: preset === 'custom', enabled: false },
    { type: 'separator' },
    lengths('focus', 'Focus', ' min'), lengths('short', 'Break', ' min'), lengths('long', 'Long break', ' min'),
    { label: 'Long break after: ' + c.rounds + ' rounds', submenu: CHOICES.rounds.map((v) => ({ label: v + ' rounds', type: 'radio', checked: c.rounds === v, click: () => pomo.setLengths({ rounds: v }) })) },
  ] });
  items.push({ label: 'Hold reminders while I focus', type: 'checkbox', checked: c.dnd, click: (mi) => pomo.setLengths({ dnd: mi.checked }) });
  return items;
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
    { label: pomo && pomo.running ? (pomo.phase === 'focus' ? '🍅 Focus ' : '☕ Break ') + mmss(pomo.left()) + (pomo.paused ? ' (paused)' : '') : '🍅 Pomodoro timer', submenu: pomo ? pomoMenu() : [] },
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
    { label: 'Show today\'s to-do list', enabled: !!(todo && todo.sources().length), click: () => showAgenda() },
    { label: 'To-do list…', click: openTodoWindow },
    { label: 'Refresh to-do list now', enabled: !!(todo && todo.sources().length), click: async () => {
        send({ type: 'state', state: 'reading', text: 'Reading your sheets…' });
        await todo.refreshNow();
        const s = todo.snapshot();
        send({ type: 'state', state: 'done', text: 'Up to date! ' + (s.today.length + s.overdue.length) + ' for today', ttl: 3500 });
        showAgenda();
      } },
    { label: 'Pet settings', submenu: [
        { label: 'Character', submenu: CHARACTERS.map(([id, label]) => ({ label, type: 'radio', checked: settings.character === id, click: () => { settings.character = id; saveSettings(); send({ type: 'character', id }); send({ type: 'state', state: 'done', text: 'Hi, I\'m your ' + label.toLowerCase() + '!', ttl: 3000 }); } })) },
        { label: 'Sound', submenu: [
            { label: 'Sound on', type: 'checkbox', checked: !settings.muted, click: (mi) => setSoundSettings({ muted: !mi.checked }) },
            { label: 'Sound when Claude is done', type: 'checkbox', checked: settings.doneSound, enabled: !settings.muted, click: (mi) => { setSoundSettings({ doneSound: mi.checked }); if (mi.checked) send({ type: 'playSound', pack: settings.soundPack, moment: 'done' }); } },
            { type: 'separator' },
            ...SOUND_PACKS.map(([id, label]) => ({ label, type: 'radio', checked: settings.soundPack === id, click: () => { setSoundSettings({ pack: id }); send({ type: 'playSound', pack: id, moment: 'asking' }); } })),
            { type: 'separator' },
            { label: 'Volume and preview…', click: openSoundWindow },
          ] },
        { label: 'Size', submenu: [size(0.4, 'Small'), size(0.5, 'Medium'), size(0.75, 'Large'), size(1, 'Extra large')] },
        { label: settings.corner === 'custom' ? 'Move to corner' : 'Corner', submenu: [corner('bottom-right', 'Bottom right'), corner('bottom-left', 'Bottom left'), corner('top-right', 'Top right'), corner('top-left', 'Top left')] },
        { type: 'separator' },
        { label: 'Work along with me (follow my apps)', type: 'checkbox', checked: settings.followMe, click: (mi) => {
            settings.followMe = mi.checked; saveSettings();
            mi.checked ? startActivity() : stopActivity();
          } },
        { label: 'Sleepy at night (10 PM – 6 AM)', type: 'checkbox', checked: settings.sleepyAtNight, click: (mi) => { settings.sleepyAtNight = mi.checked; saveSettings(); send({ type: 'night', enabled: mi.checked }); } },
        { type: 'separator' },
        { label: 'Preview animations', submenu: Object.entries(PREVIEWS).map(([s, [label, text]]) => ({ label, click: () => send({ type: 'state', state: s, text, ttl: 6000, alert: s === 'asking' }) }))
            .concat([{ label: 'notification', click: () => send({ type: 'notify', app: 'Phone', title: 'Mom', body: 'Dinner at 7?' }) },
              { label: 'calendar reminder', click: () => send({ type: 'notify', app: '📅 In 30 min', title: 'Team standup', body: 'at 10:00 AM', ttl: 20000 }) }]) },
    ] },
    { type: 'separator' },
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
    const wasAway = userAway;
    userAway = a.mode === 'away';
    if (wasAway && !userAway) autoAgenda();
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
  // 7/12 means 7 December where the computer's region writes the day first
  try {
    const parts = new Intl.DateTimeFormat(app.getSystemLocale() || undefined).formatToParts(new Date(2026, 11, 7));
    sheets.setDayFirst(parts.findIndex((p) => p.type === 'day') < parts.findIndex((p) => p.type === 'month'));
  } catch {}
  if (process.platform === 'win32') app.setAppUserModelId('DeskPet');
  if (IS_MAC && app.dock) app.dock.hide();
  createWindow();
  createTray();
  startPomodoro();
  startServer();
  if (settings.watchNotifications) startWatcher();
  // after the hello bubble, so a reminder that's already due isn't hidden by it
  win.webContents.once('did-finish-load', () => setTimeout(startTodo, 4000));
  // today's list the first time each day the computer wakes or is unlocked
  const wake = () => setTimeout(() => autoAgenda(), 3000);
  powerMonitor.on('resume', wake);
  powerMonitor.on('unlock-screen', wake);
  win.on('move', placeAgenda);
  updater = new Updater({ onReady: offerUpdate, onStatus: (text) => send({ type: 'state', state: 'idle', text, ttl: 4000 }) });
  updater.start();
  if (settings.followMe) win.webContents.once('did-finish-load', () => setTimeout(startActivity, 1500));
  win.webContents.once('did-finish-load', () => {
    send({ type: 'muted', muted: settings.muted });
    sendSound();
    send({ type: 'character', id: settings.character });
    send({ type: 'night', enabled: settings.sleepyAtNight });
    sendPomo();
    const st = hooks.status();
    send({ type: 'state', state: 'done', text: st.installed ? 'Hello!' : 'Hi! Right-click me to pick a character and connect Claude Code', ttl: st.installed ? 3000 : 9000 });
  });
});

app.on('window-all-closed', (e) => e.preventDefault());
app.on('will-quit', () => globalShortcut.unregisterAll());
app.on('before-quit', () => { stopWatcher(); stopTodo(); if (activity) activity.stop(); });

// Adds / removes the pet's hooks in the user's Claude Code settings (~/.claude/settings.json).
// Every hook just forwards the event JSON to the pet on 127.0.0.1. A backup is written first.
const fs = require('fs');
const path = require('path');
const os = require('os');

const EVENTS = ['SessionStart', 'UserPromptSubmit', 'PreToolUse', 'PostToolUse', 'PermissionRequest', 'Notification', 'Stop', 'SessionEnd'];
const MARK = '/redpanda-hook';

const settingsFile = () => path.join(os.homedir(), '.claude', 'settings.json');
const CURL = process.platform === 'win32' ? 'curl.exe' : 'curl';
const command = (port) => `${CURL} -s -m 2 -X POST -H "Content-Type: application/json" --data-binary @- http://127.0.0.1:${port}${MARK}`;
const isOurs = (h) => h && typeof h.command === 'string' && h.command.includes(MARK);

function read() {
  try { return JSON.parse(fs.readFileSync(settingsFile(), 'utf8')); } catch (e) {
    if (e.code === 'ENOENT') return {};
    throw new Error('settings.json is not valid JSON, so I left it alone');
  }
}

function write(obj) {
  const f = settingsFile();
  fs.mkdirSync(path.dirname(f), { recursive: true });
  if (fs.existsSync(f)) fs.copyFileSync(f, f + '.before-redpanda.bak');
  fs.writeFileSync(f, JSON.stringify(obj, null, 2));
}

function strip(cfg) {
  if (!cfg.hooks) return cfg;
  for (const ev of Object.keys(cfg.hooks)) {
    const groups = (cfg.hooks[ev] || []).map((g) => ({ ...g, hooks: (g.hooks || []).filter((h) => !isOurs(h)) }))
      .filter((g) => g.hooks.length);
    if (groups.length) cfg.hooks[ev] = groups; else delete cfg.hooks[ev];
  }
  if (!Object.keys(cfg.hooks).length) delete cfg.hooks;
  return cfg;
}

function install(port) {
  try {
    const cfg = strip(read());
    cfg.hooks = cfg.hooks || {};
    for (const ev of EVENTS) {
      const group = { hooks: [{ type: 'command', command: command(port), timeout: 3 }] };
      if (ev === 'PreToolUse' || ev === 'PostToolUse' || ev === 'PermissionRequest') group.matcher = '*';
      cfg.hooks[ev] = (cfg.hooks[ev] || []).concat([group]);
    }
    write(cfg);
    return { ok: true };
  } catch (e) { return { ok: false, error: e.message }; }
}

function uninstall() {
  try { write(strip(read())); return { ok: true }; } catch (e) { return { ok: false, error: e.message }; }
}

function status() {
  try {
    const cfg = read();
    const installed = !!(cfg.hooks && Object.values(cfg.hooks).some((gs) => (gs || []).some((g) => (g.hooks || []).some(isOurs))));
    return { installed };
  } catch { return { installed: false }; }
}

module.exports = { install, uninstall, status, EVENTS };

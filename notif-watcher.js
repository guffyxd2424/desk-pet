// Watches the Windows notification database for new toast notifications.
// Phone Link mirrors phone notifications as Windows toasts, so those show up here too.
// Read-only for the original: each check copies the database (+ its WAL) to a temp folder and reads the copy.
const fs = require('fs');
const path = require('path');
const os = require('os');

let sqlite = null;
try { sqlite = require('node:sqlite'); } catch {}

const DB_DIR = path.join(process.env.LOCALAPPDATA || '', 'Microsoft', 'Windows', 'Notifications');
const DB = path.join(DB_DIR, 'wpndatabase.db');

function decodeXml(s) {
  return s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n)).replace(/&amp;/g, '&');
}

function parsePayload(buf) {
  const xml = Buffer.isBuffer(buf) || buf instanceof Uint8Array ? Buffer.from(buf).toString('utf8') : String(buf || '');
  const texts = [];
  const re = /<text\b[^>]*>([\s\S]*?)<\/text>/gi;
  let m;
  while ((m = re.exec(xml))) { const t = decodeXml(m[1]).trim(); if (t) texts.push(t); }
  return { title: texts[0] || '', body: texts.slice(1).join(' · ') };
}

function appName(primaryId) {
  const id = String(primaryId || '');
  if (/YourPhone|PhoneLink|CrossDevice/i.test(id)) return 'Phone';
  if (/Outlook|olk/i.test(id)) return 'Outlook';
  if (/Teams/i.test(id)) return 'Teams';
  if (/WhatsApp/i.test(id)) return 'WhatsApp';
  if (/Discord/i.test(id)) return 'Discord';
  if (/Slack/i.test(id)) return 'Slack';
  if (/Chrome/i.test(id)) return 'Chrome';
  if (/Edge/i.test(id)) return 'Edge';
  if (/Firefox/i.test(id)) return 'Firefox';
  if (/Brave/i.test(id)) return 'Brave';
  if (/Claude/i.test(id)) return 'Claude';
  let name = id.split('!')[0].split('\\').pop().split('_')[0];
  name = name.replace(/\.exe$/i, '').split('.').pop();
  return name || 'Notification';
}

class NotificationWatcher {
  constructor(onNotify, onError) {
    this.onNotify = onNotify;
    this.onError = onError || (() => {});
    this.lastId = null;
    this.lastStamp = '';
    this.timer = null;
    this.tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'redpanda-'));
    this.errored = false;
  }

  start() {
    if (!sqlite) { this.onError('node:sqlite is not available'); return; }
    if (!fs.existsSync(DB)) { this.onError('notification database not found at ' + DB); return; }
    this.check(true);
    this.timer = setInterval(() => this.check(false), 2500);
  }

  stop() {
    clearInterval(this.timer);
    try { fs.rmSync(this.tmp, { recursive: true, force: true }); } catch {}
  }

  stamp() {
    const parts = [];
    for (const f of [DB, DB + '-wal']) {
      try { const s = fs.statSync(f); parts.push(s.mtimeMs + ':' + s.size); } catch { parts.push('-'); }
    }
    return parts.join('|');
  }

  check(first) {
    const st = this.stamp();
    if (!first && st === this.lastStamp) return;
    this.lastStamp = st;
    const copy = path.join(this.tmp, 'wpn.db');
    let db = null;
    try {
      for (const ext of ['-wal', '-shm']) { try { fs.rmSync(copy + ext, { force: true }); } catch {} }
      fs.copyFileSync(DB, copy);
      try { fs.copyFileSync(DB + '-wal', copy + '-wal'); } catch {}
      db = new sqlite.DatabaseSync(copy);
      const rows = db.prepare(
        `SELECT n.Id AS id, n.Payload AS payload, h.PrimaryId AS app
           FROM Notification n LEFT JOIN NotificationHandler h ON n.HandlerId = h.RecordId
          WHERE n.Type = 'toast' AND n.Id > ? ORDER BY n.Id`
      ).all(this.lastId == null ? -1 : this.lastId);
      if (rows.length) {
        const maxId = rows[rows.length - 1].id;
        if (this.lastId != null) {
          for (const r of rows.slice(-3)) {
            const app = appName(r.app);
            if (/RedPandaPet/i.test(String(r.app))) continue;
            const { title, body } = parsePayload(r.payload);
            if (!title && !body) continue;
            this.onNotify({ app, title, body });
          }
        }
        this.lastId = maxId;
      } else if (this.lastId == null) {
        this.lastId = 0;
      }
      this.errored = false;
    } catch (e) {
      if (!this.errored) this.onError(e.message);
      this.errored = true;
    } finally {
      try { db && db.close(); } catch {}
    }
  }
}

module.exports = { NotificationWatcher, parsePayload, appName };

// ---------------- macOS ----------------
// Notification Center keeps delivered notifications in a small SQLite database. Reading it needs
// Full Disk Access for Desk Pet (System Settings > Privacy & Security > Full Disk Access).
// iPhone notifications show up here too when iPhone Mirroring / Continuity forwards them to the Mac.
function macDbPath() {
  const candidates = [path.join(os.homedir(), 'Library', 'Group Containers', 'group.com.apple.usernoted', 'db2', 'db')];
  try {
    const dir = require('child_process').execSync('getconf DARWIN_USER_DIR', { encoding: 'utf8' }).trim();
    if (dir) candidates.push(path.join(dir, 'com.apple.notificationcenter', 'db2', 'db'));
  } catch {}
  return candidates.find((p) => { try { fs.accessSync(p, fs.constants.F_OK); return true; } catch { return false; } }) || candidates[0];
}

function macAppName(bundle) {
  const id = String(bundle || '');
  if (/iphone|continuity|mirroring|ScreenContinuity/i.test(id)) return 'iPhone';
  if (/MobileSMS|iChat/i.test(id)) return 'Messages';
  if (/com\.apple\.mail/i.test(id)) return 'Mail';
  if (/FaceTime/i.test(id)) return 'FaceTime';
  if (/Slack/i.test(id)) return 'Slack';
  if (/WhatsApp/i.test(id)) return 'WhatsApp';
  if (/Discord/i.test(id)) return 'Discord';
  if (/claude/i.test(id)) return 'Claude';
  const last = id.split('.').pop() || 'Notification';
  return last.charAt(0).toUpperCase() + last.slice(1);
}

class MacNotificationWatcher {
  constructor(onNotify, onError) {
    this.onNotify = onNotify;
    this.onError = onError || (() => {});
    this.lastId = null;
    this.timer = null;
    this.tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'deskpet-'));
    this.errored = false;
    this.db = macDbPath();
    try { this.bplist = require('bplist-parser'); } catch { this.bplist = null; }
  }

  start() {
    if (!sqlite) { this.onError('node:sqlite is not available'); return; }
    this.check(true);
    this.timer = setInterval(() => this.check(false), 3000);
  }

  stop() {
    clearInterval(this.timer);
    try { fs.rmSync(this.tmp, { recursive: true, force: true }); } catch {}
  }

  parse(blob) {
    if (!blob || !this.bplist) return { title: '', body: '' };
    try {
      const obj = this.bplist.parseBuffer(Buffer.from(blob))[0] || {};
      const req = obj.req || {};
      const title = [req.titl, req.subt].filter(Boolean).join(' · ');
      return { title: String(title || ''), body: String(req.body || '') };
    } catch { return { title: '', body: '' }; }
  }

  check(first) {
    const copy = path.join(this.tmp, 'nc.db');
    let db = null;
    try {
      for (const ext of ['-wal', '-shm']) { try { fs.rmSync(copy + ext, { force: true }); } catch {} }
      fs.copyFileSync(this.db, copy);
      try { fs.copyFileSync(this.db + '-wal', copy + '-wal'); } catch {}
      db = new sqlite.DatabaseSync(copy);
      const rows = db.prepare(
        `SELECT r.rec_id AS id, r.data AS data, a.identifier AS app
           FROM record r LEFT JOIN app a ON r.app_id = a.app_id
          WHERE r.rec_id > ? ORDER BY r.rec_id`
      ).all(this.lastId == null ? -1 : this.lastId);
      if (rows.length) {
        if (this.lastId != null) {
          for (const r of rows.slice(-3)) {
            if (/deskpet/i.test(String(r.app))) continue;
            const { title, body } = this.parse(r.data);
            if (!title && !body) continue;
            this.onNotify({ app: macAppName(r.app), title, body });
          }
        }
        this.lastId = rows[rows.length - 1].id;
      } else if (this.lastId == null) this.lastId = 0;
      this.errored = false;
    } catch (e) {
      if (!this.errored) this.onError(e.code === 'EPERM' || e.code === 'EACCES' ? 'needs-full-disk-access' : e.message);
      this.errored = true;
    } finally {
      try { db && db.close(); } catch {}
    }
  }
}

module.exports.MacNotificationWatcher = MacNotificationWatcher;

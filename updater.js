// Self-updater: checks the GitHub release page set in package.json ("deskpet.updateRepo": "owner/repo"),
// downloads a newer DeskPet-Setup-x.y.z.exe, checks its SHA-256 against what GitHub reports,
// then runs it silently (the installer restarts the pet).
const { app, net } = require('electron');
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { spawn } = require('child_process');

const pkg = require('./package.json');
const REPO = (pkg.deskpet && pkg.deskpet.updateRepo) || '';
const CHECK_EVERY = 6 * 60 * 60 * 1000;

function newer(a, b) {
  const pa = String(a).replace(/^v/, '').split('.').map((n) => parseInt(n, 10) || 0);
  const pb = String(b).replace(/^v/, '').split('.').map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < 3; i++) { if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) > (pb[i] || 0); }
  return false;
}

function getJSON(url) {
  return new Promise((resolve, reject) => {
    const req = net.request({ url, headers: { 'User-Agent': 'DeskPet-Updater', Accept: 'application/vnd.github+json' } });
    let body = '';
    req.on('response', (res) => {
      res.on('data', (c) => { body += c; });
      res.on('end', () => {
        if (res.statusCode !== 200) return reject(new Error('HTTP ' + res.statusCode));
        try { resolve(JSON.parse(body)); } catch (e) { reject(e); }
      });
    });
    req.on('error', reject);
    req.end();
  });
}

function download(url, dest) {
  return new Promise((resolve, reject) => {
    const req = net.request({ url, headers: { 'User-Agent': 'DeskPet-Updater', Accept: 'application/octet-stream' }, redirect: 'follow' });
    const out = fs.createWriteStream(dest);
    const hash = crypto.createHash('sha256');
    req.on('response', (res) => {
      if (res.statusCode !== 200) { out.destroy(); return reject(new Error('HTTP ' + res.statusCode)); }
      res.on('data', (c) => { hash.update(c); out.write(c); });
      res.on('end', () => out.end(() => resolve(hash.digest('hex'))));
      res.on('error', reject);
    });
    req.on('error', reject);
    req.end();
  });
}

class Updater {
  constructor({ onReady, onStatus }) {
    this.onReady = onReady || (() => {});
    this.onStatus = onStatus || (() => {});
    this.ready = null;      // { version, file }
    this.busy = false;
    this.timer = null;
  }

  get enabled() { return !!REPO && (process.platform === 'win32' || process.platform === 'darwin') && app.isPackaged; }

  start() {
    if (!this.enabled) return;
    setTimeout(() => this.check(), 60 * 1000);
    this.timer = setInterval(() => this.check(), CHECK_EVERY);
  }

  async check(manual = false) {
    if (!REPO) { if (manual) this.onStatus('Updates are not set up in this build'); return; }
    if (this.busy) return;
    if (this.ready) { if (manual) this.onReady(this.ready); return; }
    this.busy = true;
    try {
      const rel = await getJSON(`https://api.github.com/repos/${REPO}/releases/latest`);
      const version = String(rel.tag_name || '').replace(/^v/, '');
      if (!newer(version, app.getVersion())) { if (manual) this.onStatus('You have the newest version (' + app.getVersion() + ')'); return; }
      const want = process.platform === 'darwin'
        ? new RegExp('^DeskPet-mac-' + process.arch + '-.*\\.zip$', 'i')
        : /^DeskPet-Setup-.*\.exe$/i;
      const asset = (rel.assets || []).find((a) => want.test(a.name));
      if (!asset) { if (manual) this.onStatus('No installer found in the newest release'); return; }
      const dir = path.join(os.tmpdir(), 'DeskPetUpdate');
      fs.mkdirSync(dir, { recursive: true });
      const file = path.join(dir, asset.name);
      const sha = await download(asset.browser_download_url, file);
      const expected = String(asset.digest || '').replace(/^sha256:/i, '').toLowerCase();
      if (expected && expected !== sha) { fs.rmSync(file, { force: true }); throw new Error('download check failed'); }
      if (!expected && fs.statSync(file).size !== asset.size) { fs.rmSync(file, { force: true }); throw new Error('download incomplete'); }
      this.ready = { version, file, notes: String(rel.body || '').split('\n')[0].slice(0, 80) };
      this.onReady(this.ready);
    } catch (e) {
      if (manual) this.onStatus('Could not check for updates right now');
      console.error('[update]', e.message);
    } finally { this.busy = false; }
  }

  install() {
    if (!this.ready) return false;
    if (process.platform === 'darwin') return this.installMac();
    // /S = silent install; the installer closes this app, replaces the files and starts the new version
    spawn(this.ready.file, ['/S'], { detached: true, stdio: 'ignore', windowsHide: true }).unref();
    setTimeout(() => app.quit(), 300);
    return true;
  }

  // macOS: unzip the new app next to the old one once this app has quit, swap them, and reopen
  installMac() {
    const bundle = path.resolve(app.getPath('exe'), '..', '..', '..');
    if (!bundle.endsWith('.app')) return false;
    const work = path.join(os.tmpdir(), 'DeskPetUpdate', 'unpacked');
    const script = path.join(os.tmpdir(), 'DeskPetUpdate', 'apply.sh');
    const q = (s) => "'" + String(s).replace(/'/g, "'\\''") + "'";
    fs.writeFileSync(script, [
      '#!/bin/sh',
      `while kill -0 ${process.pid} 2>/dev/null; do sleep 0.5; done`,
      `rm -rf ${q(work)} && mkdir -p ${q(work)}`,
      `/usr/bin/ditto -x -k ${q(this.ready.file)} ${q(work)} || exit 1`,
      `NEW=$(ls -d ${q(work)}/*.app | head -n 1)`,
      `[ -d "$NEW" ] || exit 1`,
      `rm -rf ${q(bundle)} && mv "$NEW" ${q(bundle)}`,
      `/usr/bin/xattr -cr ${q(bundle)} 2>/dev/null`,
      `/usr/bin/open ${q(bundle)}`,
    ].join('\n'), { mode: 0o755 });
    spawn('/bin/sh', [script], { detached: true, stdio: 'ignore' }).unref();
    setTimeout(() => app.quit(), 300);
    return true;
  }

  stop() { clearInterval(this.timer); }
}

module.exports = { Updater, REPO, newer };

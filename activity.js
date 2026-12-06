// Watches what the user is doing on Windows: which app is in front, and how long since the last key press / mouse move.
// Nothing is stored or sent anywhere; it only picks an animation for the pet.
const { spawn, execFile } = require('child_process');
const { powerMonitor } = require('electron');

const PS_SCRIPT = `
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
Add-Type @"
using System; using System.Runtime.InteropServices; using System.Text;
public class DeskPetWin {
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern int GetWindowThreadProcessId(IntPtr h, out int pid);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
}
"@
while ($true) {
  $h = [DeskPetWin]::GetForegroundWindow(); $p = 0
  [void][DeskPetWin]::GetWindowThreadProcessId($h, [ref]$p)
  $sb = New-Object System.Text.StringBuilder 512
  [void][DeskPetWin]::GetWindowText($h, $sb, 512)
  $n = ''
  try { $n = (Get-Process -Id $p -ErrorAction Stop).ProcessName } catch {}
  [Console]::Out.WriteLine($n + [char]9 + $sb.ToString())
  [Console]::Out.Flush()
  Start-Sleep -Seconds 2
}
`;

const has = (list, s) => list.some((x) => s === x || (x.length >= 4 && s.startsWith(x)));
const CODE = ['xcode', 'android studio', 'intellij idea', 'visual studio code', 'nova', 'bbedit', 'textedit', 'code', 'cursor', 'windsurf', 'devenv', 'idea', 'pycharm', 'webstorm', 'rider', 'clion', 'goland', 'phpstorm', 'rubymine', 'datagrip', 'studio64', 'sublime_text', 'notepad++', 'notepad', 'nvim', 'vim', 'gvim', 'zed', 'eclipse', 'atom', 'fleet', 'spyder', 'rstudio', 'jupyter', 'matlab', 'arduino'];
const TERMINAL = ['terminal', 'iterm2', 'ghostty', 'kitty', 'windowsterminal', 'wt', 'cmd', 'powershell', 'pwsh', 'wezterm', 'alacritty', 'mintty', 'git-bash', 'putty', 'mobaxterm', 'termius', 'hyper', 'tabby', 'warp'];
const DOCS = ['microsoft word', 'microsoft excel', 'microsoft powerpoint', 'microsoft onenote', 'pages', 'numbers', 'keynote', 'notes', 'bear', 'craft', 'ulysses', 'winword', 'excel', 'powerpnt', 'onenote', 'notion', 'obsidian', 'acrobat', 'acrord32', 'foxitpdfreader', 'wps', 'et', 'wpp', 'soffice', 'typora', 'evernote', 'logseq', 'scrivener', 'xmind', 'miro'];
const COMMS = ['mail', 'messages', 'microsoft outlook', 'microsoft teams', 'zoom.us', 'outlook', 'olk', 'hxoutlook', 'thunderbird', 'teams', 'ms-teams', 'slack', 'zoom', 'webex', 'lark', 'feishu', 'dingtalk', 'wechat', 'weixin', 'line', 'telegram', 'whatsapp', 'signal', 'kakaotalk'];
const DESIGN = ['final cut pro', 'logic pro', 'garageband', 'imovie', 'sketch', 'pixelmator pro', 'adobe photoshop', 'adobe illustrator', 'figma', 'photoshop', 'illustrator', 'afterfx', 'adobe premiere pro', 'premiere', 'indesign', 'lightroom', 'blender', 'unity', 'unrealeditor', 'godot', 'canva', 'aseprite', 'krita', 'clipstudiopaint', 'procreate', 'resolve', 'capcut', 'sketchup', 'fusion360', 'acad', 'solidworks', 'rhino', 'cinema 4d', 'maya', '3dsmax', 'zbrush', 'affinity', 'gimp', 'inkscape', 'obs64', 'audacity', 'flstudio', 'ableton'];
const CLAUDE = ['claude'];
const BROWSERS = ['safari', 'google chrome', 'microsoft edge', 'chrome', 'msedge', 'firefox', 'brave', 'opera', 'arc', 'vivaldi', 'iexplore', 'whale', 'thorium', 'zen'];
const RELAX_APPS = ['music', 'tv', 'podcasts', 'photo booth', 'chess', 'spotify', 'vlc', 'potplayer', 'mpc-hc', 'netflix', 'steam', 'epicgameslauncher', 'battle.net', 'riotclientservices', 'leagueclient', 'minecraft', 'robloxplayerbeta', 'discord', 'music.ui', 'video.ui', 'microsoft.media.player', 'disney', 'primevideo'];
const RELAX_TITLES = /youtube|netflix|twitch|prime video|disney\+|hulu|spotify|tiktok|instagram|facebook|reddit|bilibili|9gag|crunchyroll|soundcloud|steam/i;
const WRITE_TITLES = /google docs|google sheets|google slides|docs\.google|notion|gmail|outlook|overleaf|canva|figma|github|gitlab|jira|confluence|linear|trello|asana|chatgpt|claude|gemini|copilot|codepen|replit|codesandbox|stackblitz|colab|kaggle/i;

// What does the foreground app say the user is doing?
function classify(proc, title) {
  const p = String(proc || '').toLowerCase();
  if (!p || p === 'desk pet' || p === 'finder' || p === 'loginwindow' || p === 'dock' || p === 'system settings' || p === 'explorer' || p === 'searchhost' || p === 'shellexperiencehost' || p === 'startmenuexperiencehost' || p === 'lockapp') return { mode: 'idle', label: '' };
  if (has(TERMINAL, p)) return { mode: 'working', label: 'terminal' };
  if (has(CODE, p)) return { mode: 'writing', label: 'coding' };
  if (has(DOCS, p)) return { mode: 'writing', label: 'documents' };
  if (has(COMMS, p)) return { mode: 'writing', label: 'messages' };
  if (has(DESIGN, p)) return { mode: 'working', label: 'design' };
  if (has(CLAUDE, p)) return { mode: 'writing', label: 'Claude' };
  if (has(RELAX_APPS, p)) return { mode: 'relax', label: 'fun' };
  if (has(BROWSERS, p)) {
    if (RELAX_TITLES.test(title)) return { mode: 'relax', label: 'watching' };
    if (WRITE_TITLES.test(title)) return { mode: 'writing', label: 'web work' };
    return { mode: 'reading', label: 'browsing' };
  }
  // any other app the user is actively using counts as working
  return { mode: 'working', label: p };
}

class ActivityWatcher {
  // onChange({ mode, label }) with mode: writing | reading | working | relax | idle | away
  constructor(onChange) {
    this.onChange = onChange;
    this.proc = null;
    this.fg = { proc: '', title: '' };
    this.timer = null;
    this.last = '';
    this.buf = '';
  }

  start() {
    if (process.platform === 'win32') this.startForeground();
    if (process.platform === 'darwin') this.macTimer = setInterval(() => this.pollMac(), 2000);
    this.timer = setInterval(() => this.tick(), 2000);
    this.tick();
  }

  startForeground() {
    const encoded = Buffer.from(PS_SCRIPT, 'utf16le').toString('base64');
    try {
      this.proc = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-WindowStyle', 'Hidden', '-EncodedCommand', encoded], { windowsHide: true });
    } catch (e) { console.error('[activity]', e.message); return; }
    this.proc.stdout.setEncoding('utf8');
    this.proc.stdout.on('data', (d) => {
      this.buf += d;
      const lines = this.buf.split(/\r?\n/);
      this.buf = lines.pop();
      const line = lines.filter(Boolean).pop();
      if (line) { const [proc, ...t] = line.split('\t'); this.fg = { proc: proc.trim(), title: t.join('\t').trim() }; }
    });
    this.proc.on('exit', () => {
      this.proc = null;
      // restart quietly if it dies, unless we were stopped
      if (this.timer) setTimeout(() => this.timer && this.startForeground(), 10000);
    });
  }

  // macOS: lsappinfo tells us the frontmost app without any permission prompts (no window titles, though)
  pollMac() {
    execFile('/usr/bin/lsappinfo', ['front'], { timeout: 1500 }, (err, asn) => {
      if (err || !asn.trim()) return;
      execFile('/usr/bin/lsappinfo', ['info', '-only', 'name', asn.trim()], { timeout: 1500 }, (e2, out) => {
        if (e2) return;
        const m = out.match(/"(?:LSDisplayName|name)"\s*=\s*"([^"]*)"/i);
        if (m) this.fg = { proc: m[1], title: '' };
      });
    });
  }

  tick() {
    let idle = 0;
    try { idle = powerMonitor.getSystemIdleTime(); } catch {}
    let r;
    if (idle >= 180) r = { mode: 'away', label: '' };
    else if (idle >= 45) r = { mode: 'idle', label: '' };
    else r = classify(this.fg.proc, this.fg.title);
    const key = r.mode + '|' + r.label;
    if (key !== this.last) { this.last = key; this.onChange(r); }
  }

  stop() {
    clearInterval(this.timer); this.timer = null;
    clearInterval(this.macTimer);
    if (this.proc) { try { this.proc.kill(); } catch {} this.proc = null; }
  }
}

module.exports = { ActivityWatcher, classify };

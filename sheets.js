// Reading to-do items out of any spreadsheet: a Google Sheet "published to the web", an Excel file on
// this computer, or an Excel file shared from OneDrive. Every tab is read. The pet guesses which
// column holds the date, the name of the item, an optional time, a done/status column and a repeat
// column, and says when it is unsure so the person can pick the columns in the to-do window.
const ExcelJS = require('exceljs');

// ---------- links ----------
function linkKind(url) {
  let u;
  try { u = new URL(url); } catch { return null; }
  const h = u.hostname.toLowerCase();
  if (h === 'docs.google.com' && u.pathname.startsWith('/spreadsheets/')) return 'gsheet';
  if (h === 'calendar.google.com' || /\.ics$/i.test(u.pathname) || /\/ical\//i.test(u.pathname)) return 'calendar';
  if (h === '1drv.ms' || h.endsWith('onedrive.live.com') || h === 'onedrive.com') return 'onedrive';
  if (h.endsWith('.sharepoint.com')) return 'sharepoint';
  if (/\.(xlsx|csv)$/i.test(u.pathname)) return 'file-link';
  return null;
}

// the URLs to try, best first, for a link the person pasted
function downloadUrls(url) {
  const u = new URL(url);
  const kind = linkKind(url);
  const out = [];
  if (kind === 'gsheet') {
    // published: /spreadsheets/d/e/<key>/pubhtml or /pub?output=csv -> the whole workbook as .xlsx (all tabs)
    const pub = u.pathname.match(/^\/spreadsheets\/d\/e\/([\w-]+)/);
    if (pub) {
      // a throwaway parameter so no cache between here and Google hands back an old copy
      out.push(`https://docs.google.com/spreadsheets/d/e/${pub[1]}/pub?output=xlsx&cachebust=${Date.now()}`);
      out.push(`https://docs.google.com/spreadsheets/d/e/${pub[1]}/pub?output=xlsx`);
      if (u.searchParams.get('gid')) out.push(`https://docs.google.com/spreadsheets/d/e/${pub[1]}/pub?gid=${u.searchParams.get('gid')}&single=true&output=xlsx`);
      return out;
    }
    // a normal sheet link shared as "anyone with the link can view"
    const id = u.pathname.match(/^\/spreadsheets\/d\/([\w-]+)/);
    if (id) out.push(`https://docs.google.com/spreadsheets/d/${id[1]}/export?format=xlsx&cachebust=${Date.now()}`, `https://docs.google.com/spreadsheets/d/${id[1]}/export?format=xlsx`);
    return out;
  }
  if (kind === 'onedrive') {
    const b64 = Buffer.from(url).toString('base64').replace(/=+$/, '').replace(/\//g, '_').replace(/\+/g, '-');
    out.push(`https://api.onedrive.com/v1.0/shares/u!${b64}/root/content`);
    const d = new URL(url); d.searchParams.set('download', '1'); out.push(d.toString());
    return out;
  }
  if (kind === 'sharepoint') {
    const d = new URL(url); d.searchParams.set('download', '1'); out.push(d.toString());
    return out;
  }
  return [url];
}

// ---------- reading a workbook into plain tabs ----------
// A cell becomes: null, a string, a number, a boolean, or a { y, m, d, h, mi, hasTime, timeOnly } date.
function cellValue(v) {
  if (v === null || v === undefined) return null;
  if (v instanceof Date) {
    // exceljs gives the sheet's wall-clock time in the UTC fields
    const y = v.getUTCFullYear(), m = v.getUTCMonth() + 1, d = v.getUTCDate(), h = v.getUTCHours(), mi = v.getUTCMinutes();
    const timeOnly = y < 1901; // a time cell is a date on 30 Dec 1899
    return { y, m, d, h, mi, hasTime: timeOnly || h !== 0 || mi !== 0, timeOnly };
  }
  if (typeof v === 'object') {
    if ('result' in v) return cellValue(v.result);
    if (Array.isArray(v.richText)) return v.richText.map((r) => r.text).join('');
    if ('text' in v) return cellValue(v.text);
    if ('error' in v) return null;
    return null;
  }
  if (typeof v === 'string') { const s = v.trim(); return s || null; }
  return v;
}

async function parseXlsx(buffer) {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buffer);
  const tabs = [];
  wb.eachSheet((ws) => {
    if (ws.state && ws.state !== 'visible') return;
    const rows = [];
    ws.eachRow({ includeEmpty: true }, (row, i) => {
      if (i > 5000) return;
      const vals = Array.isArray(row.values) ? row.values.slice(1, 61) : [];
      rows[i - 1] = vals.map(cellValue);
    });
    for (let i = 0; i < rows.length; i++) if (!rows[i]) rows[i] = [];
    tabs.push({ name: ws.name, rows });
  });
  return tabs;
}

function parseCsv(text) {
  text = text.replace(/^﻿/, '');
  const delim = (text.split('\n')[0].match(/;/g) || []).length > (text.split('\n')[0].match(/,/g) || []).length ? ';' : ',';
  const rows = [];
  let row = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') q = false;
      else cell += c;
    } else if (c === '"') q = true;
    else if (c === delim) { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(cell); rows.push(row); row = []; cell = '';
    } else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return [{ name: 'Sheet1', rows: rows.slice(0, 5000).map((r) => r.map((s) => { s = s.trim(); return s ? (/^(true|false)$/i.test(s) ? /^t/i.test(s) : s) : null; })) }];
}

const isZip = (buf) => buf.length > 4 && buf[0] === 0x50 && buf[1] === 0x4b;
async function parseFile(buffer, nameHint = '') {
  if (isZip(buffer)) return parseXlsx(buffer);
  const head = buffer.slice(0, 600).toString('utf8');
  if (/^\s*<(!doctype|html)/i.test(head)) throw new Error('That link opens a web page, not the sheet itself');
  if (buffer[0] === 0xd0 && buffer[1] === 0xcf) throw new Error('Old .xls files are not supported. Save it as .xlsx in Excel first');
  if (/\.xlsx$/i.test(nameHint)) throw new Error('That file is not a readable Excel file');
  return parseCsv(buffer.toString('utf8'));
}

// ---------- understanding dates and times ----------
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const WEEKDAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
let dayFirst = false; // set from the computer's region: 7/12 is 7 December outside the US
function setDayFirst(v) { dayFirst = !!v; }

const validYmd = (y, m, d) => y > 1900 && y < 2200 && m >= 1 && m <= 12 && d >= 1 && d <= new Date(y, m, 0).getDate();

function parseTimeText(s) {
  const m = String(s).match(/\b(\d{1,2})(?:[:.](\d{2}))?\s*([ap])\.?m\.?\b/i) || String(s).match(/\b([01]?\d|2[0-3])[:.]([0-5]\d)\b/);
  if (!m) return null;
  let h = +m[1]; const mi = +(m[2] || 0);
  if (m[3]) { if (h > 12) return null; if (/p/i.test(m[3]) && h < 12) h += 12; if (/a/i.test(m[3]) && h === 12) h = 0; }
  if (h > 23 || mi > 59) return null;
  return { h, mi };
}

// a date written as text, or null. Also returns { weekday } for "Monday" / "every Monday".
function parseDateText(s, refYear) {
  s = String(s).trim().toLowerCase();
  if (!s || s.length > 60) return null;
  const time = parseTimeText(s);
  const withTime = (o) => (time ? { ...o, h: time.h, mi: time.mi, hasTime: true } : { ...o, h: 0, mi: 0, hasTime: false });
  let m;
  if ((m = s.match(/\b(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})\b/)) && validYmd(+m[1], +m[2], +m[3])) return withTime({ y: +m[1], m: +m[2], d: +m[3] });
  if ((m = s.match(/\b(\d{1,2})[-/.](\d{1,2})(?:[-/.](\d{2,4}))?\b/)) && !(m[3] === undefined && /:/.test(s.slice(m.index, m.index + m[0].length + 1)))) {
    let a = +m[1], b = +m[2], y = m[3] ? +m[3] : refYear;
    if (m[3] === undefined && !/[/]/.test(m[0])) return null; // "3.30" is more likely a time
    if (y < 100) y += 2000;
    let mo, d;
    if (a > 12) { d = a; mo = b; } else if (b > 12) { mo = a; d = b; } else if (dayFirst) { d = a; mo = b; } else { mo = a; d = b; }
    if (validYmd(y, mo, d)) return withTime({ y, m: mo, d });
  }
  // "7 Dec 2026", "Dec 7", "December 7th, 2026", "Mon 7 Dec"
  const mon = MONTHS.findIndex((x) => new RegExp('\\b' + x).test(s));
  if (mon >= 0) {
    const nums = (s.replace(/\b\d{1,2}[:.]\d{2}\b/g, '').match(/\b\d{1,4}(?:st|nd|rd|th)?\b/g) || []).map((x) => parseInt(x, 10));
    const d = nums.find((n) => n >= 1 && n <= 31);
    const y = nums.find((n) => n > 1900) || refYear;
    if (d && validYmd(y, mon + 1, d)) return withTime({ y, m: mon + 1, d });
  }
  const wd = WEEKDAYS.findIndex((x) => new RegExp('\\b' + x.slice(0, 3) + '(' + x.slice(3) + ')?s?\\b').test(s));
  if (wd >= 0 && !/\d/.test(s.replace(/\b\d{1,2}([:.]\d{2})?\s*([ap]\.?m\.?)?\b/gi, ''))) return withTime({ weekday: wd });
  return null;
}

function asDate(v, refYear) {
  if (v && typeof v === 'object') return v.timeOnly ? null : v;
  if (typeof v === 'string') return parseDateText(v, refYear);
  return null;
}
function asTime(v) {
  if (v && typeof v === 'object') return v.hasTime ? { h: v.h, mi: v.mi } : null;
  if (typeof v === 'number' && v > 0 && v < 1) { const t = Math.round(v * 1440); return { h: Math.floor(t / 60), mi: t % 60 }; }
  if (typeof v === 'string') return parseTimeText(v);
  return null;
}

// ---------- guessing the columns ----------
const HEAD = {
  date: /\b(date|day|due|deadline|when|start|on|scheduled|ngày|fecha|datum)\b/i,
  time: /\b(time|hour|at|starts?|giờ|hora|zeit)\b/i,
  title: /\b(task|title|event|work|item|name|what|subject|description|activity|job|to ?do|todo|assignment|thing|công việc|tarea|aufgabe)\b/i,
  status: /\b(status|done|complete[d]?|finished|state|progress|check(ed)?|✓|✔|ticked)\b/i,
  repeat: /\b(repeat|recur(ring|s)?|every|frequency|how often|lặp)\b/i,
};
const DONE_VALUE = /^(done|complete[d]?|finished|closed|cancel+ed|yes|y|true|x|✓|✔|☑|✅|100%|xong|hoàn thành)$/i;

function findHeader(rows) {
  for (let i = 0; i < Math.min(rows.length, 15); i++) {
    const r = rows[i] || [];
    const filled = r.filter((v) => v !== null && v !== '');
    if (filled.length < 2) continue;
    const texty = filled.every((v) => typeof v === 'string' && !parseDateText(v, 2000));
    return texty ? i : -1;
  }
  return -1;
}

const colName = (i) => { let s = ''; i++; while (i) { s = String.fromCharCode(65 + ((i - 1) % 26)) + s; i = Math.floor((i - 1) / 26); } return s; };

// { headerRow, headers[], date, time, title, status, repeat, sure } with column indexes (-1 = none)
function detectColumns(tab, refYear) {
  const hr = findHeader(tab.rows);
  const width = Math.max(0, ...tab.rows.slice(0, 200).map((r) => r.length));
  const headers = [];
  for (let c = 0; c < width; c++) {
    const h = hr >= 0 ? tab.rows[hr][c] : null;
    headers.push(h ? String(h) : 'Column ' + colName(c));
  }
  const body = tab.rows.slice(hr + 1).slice(0, 400);
  const stats = headers.map((_, c) => {
    let filled = 0, dates = 0, times = 0, bools = 0, text = 0, len = 0;
    for (const r of body) {
      const v = r[c];
      if (v === null || v === undefined || v === '') continue;
      filled++;
      if (typeof v === 'boolean') bools++;
      else if (asDate(v, refYear)) dates++;
      else if (asTime(v) && (typeof v !== 'string' || v.length < 12)) times++;
      else if (typeof v === 'string') { text++; len += v.length; }
    }
    return { filled, dates, times, bools, text, avgLen: text ? len / text : 0 };
  });
  const pick = (test, exclude) => {
    const cands = headers.map((h, c) => c).filter((c) => !exclude.includes(c) && test(c));
    return cands.length ? cands[0] : -1;
  };
  const used = [];
  const dateOk = (c) => stats[c].filled > 0 && stats[c].dates / stats[c].filled >= 0.5;
  let sure = true;
  let date = pick((c) => HEAD.date.test(headers[c]) && dateOk(c), used);
  if (date < 0) date = pick(dateOk, used);
  if (date >= 0) used.push(date);
  const time = pick((c) => HEAD.time.test(headers[c]) && stats[c].times + stats[c].dates > 0 && stats[c].times >= stats[c].filled * 0.5, used);
  if (time >= 0) used.push(time);
  let status = pick((c) => HEAD.status.test(headers[c]) && stats[c].filled >= 0, used);
  if (status < 0) status = pick((c) => stats[c].bools > 0 && stats[c].bools === stats[c].filled, used);
  if (status >= 0) used.push(status);
  const repeat = pick((c) => HEAD.repeat.test(headers[c]), used);
  if (repeat >= 0) used.push(repeat);
  let title = pick((c) => HEAD.title.test(headers[c]) && stats[c].text > 0, used);
  if (title < 0) {
    sure = false;
    // the text column with the most, and longest, entries
    let best = -1, score = 0;
    headers.forEach((_, c) => { if (used.includes(c)) return; const s = stats[c].text * Math.min(stats[c].avgLen, 40); if (s > score) { score = s; best = c; } });
    title = best;
  }
  if (date >= 0 && !HEAD.date.test(headers[date])) sure = false;
  if (hr < 0) sure = false;
  return { headerRow: hr, headers, date, time, title, status, repeat, sure };
}

// ---------- turning rows into items ----------
const pad = (n) => String(n).padStart(2, '0');
const ymd = (y, m, d) => `${y}-${pad(m)}-${pad(d)}`;
const dayKey = (dt) => ymd(dt.getFullYear(), dt.getMonth() + 1, dt.getDate());

function repeatRule(v, date) {
  const s = String(v || '').toLowerCase().trim();
  if (!s || /^(no|none|never|once|-|false|0)$/.test(s)) return null;
  if (/week ?days|mon(day)?\s*-\s*fri/.test(s)) return { every: 'weekdays' };
  if (/daily|every ?day|each day|hằng ngày|mỗi ngày/.test(s)) return { every: 'day', n: 1 };
  if (/fortnight|bi-?weekly|every (2|two|other) weeks?/.test(s)) return { every: 'week', n: 2 };
  if (/week/.test(s) || WEEKDAYS.some((w) => s.includes(w))) return { every: 'week', n: 1 };
  if (/month/.test(s)) return { every: 'month', n: 1 };
  if (/year|annual/.test(s)) return { every: 'year', n: 1 };
  if (v === true || /^(yes|true|y)$/.test(s)) return { every: 'week', n: 1 };
  return null;
}

function occursOn(rule, start, day) {
  // start, day: local Dates at midnight
  if (day < start) return false;
  const diff = Math.round((day - start) / 864e5);
  switch (rule.every) {
    case 'day': return diff % rule.n === 0;
    case 'weekdays': return day.getDay() >= 1 && day.getDay() <= 5;
    case 'week': return diff % (7 * rule.n) === 0;
    case 'month': return day.getDate() === start.getDate();
    case 'year': return day.getDate() === start.getDate() && day.getMonth() === start.getMonth();
  }
  return false;
}

// items dated between `from` and `to` (local midnight Dates, inclusive) from one tab
function itemsFromTab(tab, cols, { from, to, today, prefix, source }) {
  const out = [];
  if (cols.date < 0 || cols.title < 0) return out;
  const refYear = today.getFullYear();
  for (let i = cols.headerRow + 1; i < tab.rows.length; i++) {
    const r = tab.rows[i] || [];
    const rawTitle = r[cols.title];
    if (rawTitle === null || rawTitle === undefined || rawTitle === '') continue;
    const title = String(rawTitle).replace(/\s+/g, ' ').trim();
    if (cols.status >= 0) {
      const st = r[cols.status];
      if (st === true || (typeof st === 'string' && DONE_VALUE.test(st.trim()))) continue;
      if (typeof st === 'number' && st >= 1 && /%|progress/i.test(cols.headers[cols.status])) continue;
    }
    const d = asDate(r[cols.date], refYear);
    if (!d) continue;
    let time = d.hasTime ? { h: d.h, mi: d.mi } : null;
    if (!time && cols.time >= 0) time = asTime(r[cols.time]);
    if (!time && cols.time < 0) time = parseTimeText(title);
    let rule = cols.repeat >= 0 ? repeatRule(r[cols.repeat]) : null;
    let start;
    if (d.weekday !== undefined) {
      // "Monday" / "every Monday": weekly from the first such day on or after `from`
      start = new Date(from); while (start.getDay() !== d.weekday) start.setDate(start.getDate() + 1);
      rule = { every: 'week', n: 1 };
    } else start = new Date(d.y, d.m - 1, d.d);
    const mk = (day, overdue) => {
      const at = time ? new Date(day.getFullYear(), day.getMonth(), day.getDate(), time.h, time.mi) : null;
      return {
        key: prefix + '|' + title.toLowerCase() + '|' + dayKey(day) + (time ? 'T' + pad(time.h) + pad(time.mi) : ''),
        title, date: dayKey(day), start: at, allDay: !at, source, overdue: !!overdue, repeats: !!rule,
      };
    };
    if (rule) {
      for (let day = new Date(Math.max(from, start)); day <= to; day.setDate(day.getDate() + 1)) {
        if (day >= today && occursOn(rule, start, new Date(day))) out.push(mk(new Date(day)));
      }
    } else if (start >= from && start <= to) out.push(mk(start, start < today));
  }
  return out;
}

module.exports = { linkKind, downloadUrls, parseFile, parseCsv, parseXlsx, detectColumns, itemsFromTab, parseDateText, parseTimeText, setDayFirst, isZip, dayKey };

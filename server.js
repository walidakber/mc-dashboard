#!/usr/bin/env node
'use strict';

/* ============================================================
   mcdash — Minecraft server dashboard (zero dependencies)
   Runs on the same Linux VPS as the Paper server.
   ============================================================ */

const http = require('http');
const fs = require('fs');
const path = require('path');
const net = require('net');
const os = require('os');
const { exec, execFile } = require('child_process');

const ROOT = __dirname;
const CONFIG_PATH = path.join(ROOT, 'config.json');
const PUBLIC_DIR = path.join(ROOT, 'public');

const DEFAULTS = {
  serverName: 'BD Survival',
  serverAddress: 'YOUR-SERVER-IP:25565',
  mcHost: '127.0.0.1',
  mcPort: 25565,
  maxPlayers: 50,
  serviceName: 'minecraft',
  mcDir: '/opt/minecraft',
  logPath: '/opt/minecraft/logs/latest.log',
  rcon: { host: '127.0.0.1', port: 25575, password: '' },
  schedule: { enabled: true, stopAt: '03:00', startAt: '07:00', timezone: 'Asia/Dhaka', autoStart: true },
  backup: { enabled: true, at: '03:15', keep: 7, dir: '/opt/minecraft-backups', timezone: 'Asia/Dhaka', include: [] },
  dashboard: { port: 8080 }
};

function deepMerge(base, extra) {
  const out = Object.assign({}, base);
  for (const key of Object.keys(extra || {})) {
    const val = extra[key];
    if (val && typeof val === 'object' && !Array.isArray(val) &&
        base[key] && typeof base[key] === 'object' && !Array.isArray(base[key])) {
      out[key] = deepMerge(base[key], val);
    } else if (val !== undefined) {
      out[key] = val;
    }
  }
  return out;
}

let config;
try {
  const raw = fs.readFileSync(CONFIG_PATH, 'utf8').replace(/^\uFEFF/, '');
  config = deepMerge(DEFAULTS, JSON.parse(raw));
} catch (e) {
  config = JSON.parse(JSON.stringify(DEFAULTS));
  try { fs.writeFileSync(CONFIG_PATH, JSON.stringify(config, null, 2)); } catch (_) {}
}

function saveConfig() {
  try { fs.writeFileSync(CONFIG_PATH, JSON.stringify(config, null, 2)); }
  catch (e) { console.error('config save failed:', e.message); }
}

/* ---------------- activity log ---------------- */

const activity = [];
function log(msg) {
  activity.unshift({ t: Date.now(), msg });
  if (activity.length > 60) activity.pop();
  console.log('[' + new Date().toISOString() + '] ' + msg);
}

/* ---------------- small helpers ---------------- */

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function run(cmd, timeout = 8000) {
  return new Promise((resolve) => {
    exec(cmd, { timeout, windowsHide: true }, (err, stdout, stderr) => {
      resolve({ ok: !err, stdout: String(stdout || '').trim(), stderr: String(stderr || '').trim() });
    });
  });
}

/* ---------------- system metrics ---------------- */

let cpuSnapshot = os.cpus().map((c) => ({
  idle: c.times.idle,
  total: Object.values(c.times).reduce((a, b) => a + b, 0)
}));

function cpuPercent() {
  const now = os.cpus().map((c) => ({
    idle: c.times.idle,
    total: Object.values(c.times).reduce((a, b) => a + b, 0)
  }));
  let idle = 0, total = 0;
  for (let i = 0; i < now.length; i++) {
    idle += now[i].idle - (cpuSnapshot[i]?.idle || 0);
    total += now[i].total - (cpuSnapshot[i]?.total || 0);
  }
  cpuSnapshot = now;
  return total > 0 ? Math.min(100, Math.max(0, Math.round((1 - idle / total) * 100))) : 0;
}

async function diskInfo() {
  const r = await run('df -kP /');
  if (!r.ok) return null;
  const lines = r.stdout.split('\n');
  if (lines.length < 2) return null;
  const parts = lines[1].trim().split(/\s+/);
  const total = Number(parts[1]) * 1024;
  const used = Number(parts[2]) * 1024;
  if (!total) return null;
  return { total, used, percent: Math.round((used / total) * 100) };
}

async function serviceInfo() {
  const r = await run('systemctl show -p ActiveState -p ActiveEnterTimestamp -p MainPID ' + config.serviceName);
  const map = {};
  for (const line of r.stdout.split(/\r?\n/)) {
    const i = line.indexOf('=');
    if (i > 0) map[line.slice(0, i)] = line.slice(i + 1).trim();
  }
  const active = map.ActiveState === 'active';
  let uptime = null;
  if (active && map.ActiveEnterTimestamp) {
    const t = Date.parse(map.ActiveEnterTimestamp);
    if (!isNaN(t)) uptime = Math.max(0, (Date.now() - t) / 1000);
  }
  let mcMem = null;
  const pid = Number(map.MainPID) || 0;
  if (active && pid) {
    try {
      const status = fs.readFileSync('/proc/' + pid + '/status', 'utf8');
      const m = status.match(/VmRSS:\s+(\d+)\s+kB/);
      if (m) mcMem = Number(m[1]) * 1024;
    } catch (_) {}
  }
  return { active, uptime, mcMem };
}

/* ---------------- Minecraft server-list ping ---------------- */

function varint(v) {
  const out = [];
  v = v >>> 0;
  while (true) {
    const b = v & 0x7f;
    v >>>= 7;
    if (v) out.push(b | 0x80);
    else { out.push(b); break; }
  }
  return Buffer.from(out);
}

function readVarint(buf, offset) {
  let value = 0, shift = 0, pos = offset;
  while (true) {
    if (pos >= buf.length) return [null, 0];
    const b = buf[pos++];
    value |= (b & 0x7f) << shift;
    if (!(b & 0x80)) return [value >>> 0, pos - offset];
    shift += 7;
    if (shift > 35) throw new Error('varint too big');
  }
}

function pingServer(host, port, timeout = 2500) {
  return new Promise((resolve) => {
    const started = Date.now();
    const socket = new net.Socket();
    let buf = Buffer.alloc(0);
    let settled = false;
    const done = (result) => {
      if (settled) return;
      settled = true;
      try { socket.destroy(); } catch (_) {}
      resolve(result);
    };
    socket.setTimeout(timeout);
    socket.on('timeout', () => done(null));
    socket.on('error', () => done(null));
    socket.on('close', () => done(null));
    socket.connect(port, host, () => {
      const hostBuf = Buffer.from(host, 'utf8');
      const portBuf = Buffer.alloc(2);
      portBuf.writeUInt16BE(port, 0);
      const handshake = Buffer.concat([
        Buffer.from([0x00]),
        varint(767),
        varint(hostBuf.length),
        hostBuf,
        portBuf,
        Buffer.from([0x01])
      ]);
      socket.write(Buffer.concat([varint(handshake.length), handshake]));
      socket.write(Buffer.from([0x01, 0x00])); // status request
    });
    socket.on('data', (chunk) => {
      buf = Buffer.concat([buf, chunk]);
      try {
        const [len, lenBytes] = readVarint(buf, 0);
        if (len === null) return;
        if (buf.length < lenBytes + len) return;
        let pos = lenBytes;
        const [pid, idBytes] = readVarint(buf, pos);
        if (pid !== 0x00) return done(null);
        pos += idBytes;
        const [strLen, slBytes] = readVarint(buf, pos);
        pos += slBytes;
        if (buf.length < pos + strLen) return;
        const json = JSON.parse(buf.slice(pos, pos + strLen).toString('utf8'));
        const players = json.players || {};
        const desc = typeof json.description === 'string'
          ? json.description
          : (json.description && (json.description.text || (json.description.extra || []).map((e) => e.text || '').join(''))) || '';
        done({
          online: true,
          latency: Date.now() - started,
          version: (json.version && json.version.name) || '',
          motd: String(desc).replace(/\u00a7./g, '').replace(/\n/g, ' ').trim(),
          players: {
            online: players.online || 0,
            max: players.max || 0,
            sample: (players.sample || []).map((p) => p.name).slice(0, 50)
          }
        });
      } catch (_) { /* wait for more data */ }
    });
  });
}

/* ---------------- RCON ---------------- */

function rcon(cmd, timeout = 5000) {
  return new Promise((resolve) => {
    const { host, port, password } = config.rcon || {};
    if (!password) return resolve({ ok: false, error: 'no rcon password' });
    const sock = new net.Socket();
    let buf = Buffer.alloc(0);
    let authed = false;
    let commandSent = false;
    let settled = false;
    const done = (res) => {
      if (settled) return;
      settled = true;
      try { sock.destroy(); } catch (_) {}
      resolve(res);
    };
    sock.setTimeout(timeout, () => done({ ok: commandSent, error: 'timeout' }));
    sock.on('error', (e) => done({ ok: false, error: e.message }));
    sock.on('close', () => { if (!settled) done({ ok: commandSent, error: 'closed' }); });
    const send = (id, type, body) => {
      const payload = Buffer.concat([Buffer.from(body, 'utf8'), Buffer.from([0, 0])]);
      const len = Buffer.alloc(4); len.writeInt32LE(4 + 4 + payload.length, 0);
      const rid = Buffer.alloc(4); rid.writeInt32LE(id, 0);
      const typ = Buffer.alloc(4); typ.writeInt32LE(type, 0);
      sock.write(Buffer.concat([len, rid, typ, payload]));
    };
    sock.connect(port, host, () => send(1, 3, password));
    sock.on('data', (chunk) => {
      buf = Buffer.concat([buf, chunk]);
      while (buf.length >= 4) {
        const len = buf.readInt32LE(0);
        if (buf.length < 4 + len) break;
        const packet = buf.slice(4, 4 + len);
        buf = buf.slice(4 + len);
        const id = packet.readInt32LE(0);
        const type = packet.readInt32LE(4);
        const body = packet.slice(8, Math.max(8, packet.length - 2)).toString('utf8');
        if (!authed) {
          if (type === 2 || type === 0) {
            if (id === -1) return done({ ok: false, error: 'auth failed' });
            authed = true;
            commandSent = true;
            send(2, 2, cmd);
          }
        } else if (type === 0) {
          return done({ ok: true, response: body });
        }
      }
    });
  });
}

/* ---------------- power control ---------------- */

const state = { overrideUntil: 0 };

async function doStart(manual) {
  if (manual) state.overrideUntil = Date.now() + 15 * 60 * 1000;
  log(manual ? 'ম্যানুয়ালি সার্ভার চালু করা হচ্ছে…' : 'শিডিউল অনুযায়ী সার্ভার চালু হচ্ছে…');
  const r = await run('systemctl start ' + config.serviceName, 60000);
  if (!r.ok) {
    log('চালু করা যায়নি ❌ ' + (r.stderr || 'systemctl error').slice(0, 120));
    return false;
  }
  log('সার্ভার চালু হয়েছে ✅');
  return true;
}

async function doStop() {
  log('সার্ভার বন্ধ করা হচ্ছে…');
  if (config.rcon && config.rcon.password) {
    const r = await rcon('stop');
    if (!r.ok) log('RCON ব্যর্থ: ' + (r.error || 'unknown'));
  }
  for (let i = 0; i < 20; i++) {
    await sleep(1500);
    if (!(await serviceInfo()).active) { log('সার্ভার বন্ধ হয়েছে ✅'); return true; }
  }
  log('জোর করে বন্ধ করা হচ্ছে (systemctl stop)');
  await run('systemctl stop ' + config.serviceName, 60000);
  await sleep(1000);
  const still = (await serviceInfo()).active;
  log(still ? 'সার্ভার বন্ধ করা যায়নি ❌' : 'সার্ভার বন্ধ হয়েছে ✅');
  return !still;
}

async function powerAction(action) {
  if (action === 'start') return doStart(true);
  if (action === 'stop') return doStop();
  if (action === 'restart') {
    await doStop();
    await sleep(2000);
    return doStart(true);
  }
  return false;
}

/* ---------------- schedule ---------------- */

function nowHHMM(tz) {
  try {
    const fmt = new Intl.DateTimeFormat('en-GB', { timeZone: tz, hour: '2-digit', minute: '2-digit', hour12: false });
    const parts = fmt.formatToParts(new Date());
    let h = parts.find((p) => p.type === 'hour').value;
    const m = parts.find((p) => p.type === 'minute').value;
    if (h === '24') h = '00';
    return h + ':' + m;
  } catch (_) {
    const d = new Date();
    return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
  }
}

function toMin(hhmm) {
  const p = String(hhmm || '00:00').split(':');
  return (Number(p[0]) || 0) * 60 + (Number(p[1]) || 0);
}

function inOffWindow(nowStr, stopAt, startAt) {
  const n = toMin(nowStr), s = toMin(stopAt), e = toMin(startAt);
  if (s === e) return false;
  if (s < e) return n >= s && n < e;
  return n >= s || n < e;
}

function scheduleInfo() {
  const s = config.schedule;
  const now = nowHHMM(s.timezone);
  const n = toMin(now);
  const stopM = toMin(s.stopAt), startM = toMin(s.startAt);
  return {
    enabled: !!s.enabled,
    stopAt: s.stopAt,
    startAt: s.startAt,
    timezone: s.timezone,
    now,
    nextStopIn: (stopM - n + 1440) % 1440,
    nextStartIn: (startM - n + 1440) % 1440,
    inWindow: s.enabled && inOffWindow(now, s.stopAt, s.startAt)
  };
}

let lastOff = null;
let ticking = false;

async function scheduleTick() {
  if (ticking) return;
  ticking = true;
  try {
    const s = config.schedule;
    if (!s.enabled) { lastOff = null; return; }
    const off = inOffWindow(nowHHMM(s.timezone), s.stopAt, s.startAt);
    const was = lastOff;
    lastOff = off;
    const active = (await serviceInfo()).active;

    if (was === null) {
      // first tick after dashboard start: enforce the window
      if (off && active && Date.now() > state.overrideUntil) await doStop();
      return;
    }
    if (off && !was) {
      if (Date.now() < state.overrideUntil) { log('শিডিউল স্কিপ — ম্যানুয়াল ওভাররাইড চলছে'); return; }
      if (active) await doStop();
    } else if (!off && was) {
      if (s.autoStart && !active) await doStart(false);
    }
  } finally {
    ticking = false;
  }
}

/* ---------------- backup ---------------- */

const BACKUP_ITEMS = [
  'world', 'world_nether', 'world_the_end', 'plugins', 'config',
  'server.properties', 'eula.txt', 'bukkit.yml', 'spigot.yml', 'commands.yml',
  'permissions.yml', 'ops.json', 'whitelist.json', 'banned-players.json',
  'banned-ips.json', 'start.sh'
];

const backupState = { running: false, startedAt: 0, lastResult: null, lastDate: null, lastAttemptAt: 0 };

function pad2(n) { return String(n).padStart(2, '0'); }

function nowInTz(tz) {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', hour12: false
    }).formatToParts(new Date());
    const get = (t) => parts.find((p) => p.type === t).value;
    let hh = get('hour');
    if (hh === '24') hh = '00';
    return { date: get('year') + '-' + get('month') + '-' + get('day'), hhmm: hh + ':' + get('minute') };
  } catch (_) {
    const d = new Date();
    return {
      date: d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()),
      hhmm: pad2(d.getHours()) + ':' + pad2(d.getMinutes())
    };
  }
}

function backupTz() {
  return (config.backup && config.backup.timezone) || config.schedule.timezone || 'Asia/Dhaka';
}

function backupStatePath() {
  return path.join(config.backup.dir, '.backup-state.json');
}

function loadBackupState() {
  try {
    const s = JSON.parse(fs.readFileSync(backupStatePath(), 'utf8'));
    if (s && typeof s === 'object') {
      backupState.lastDate = s.lastDate || null;
      backupState.lastResult = s.lastResult || null;
    }
  } catch (_) {}
}

function markBackupDone() {
  backupState.lastDate = nowInTz(backupTz()).date;
  try {
    fs.mkdirSync(config.backup.dir, { recursive: true });
    fs.writeFileSync(backupStatePath(), JSON.stringify({ lastDate: backupState.lastDate, lastResult: backupState.lastResult }, null, 2));
  } catch (_) {}
}

function listBackups() {
  try {
    const dir = config.backup.dir;
    return fs.readdirSync(dir)
      .filter((f) => /^backup-[\w.-]+\.tar\.gz$/.test(f))
      .map((f) => {
        const st = fs.statSync(path.join(dir, f));
        return { name: f, size: st.size, mtime: st.mtimeMs };
      })
      .sort((a, b) => b.mtime - a.mtime);
  } catch (_) { return []; }
}

function backupInfo() {
  const b = config.backup;
  const tz = backupTz();
  const now = nowInTz(tz);
  const n = toMin(now.hhmm), at = toMin(b.at || '03:15');
  return {
    enabled: !!b.enabled,
    at: b.at || '03:15',
    keep: Number(b.keep) || 7,
    dir: b.dir,
    timezone: tz,
    running: backupState.running,
    nextIn: b.enabled ? ((at - n + 1440) % 1440) : null,
    lastResult: backupState.lastResult,
    backups: listBackups().slice(0, 20)
  };
}

async function runBackup(reason) {
  if (backupState.running) return { ok: false, error: 'busy' };
  const b = config.backup;
  const dir = b.dir;
  const mcDir = config.mcDir;
  try { fs.mkdirSync(dir, { recursive: true }); } catch (_) {}
  const lockPath = path.join(dir, '.backup.lock');
  let lockFd = null;
  try {
    lockFd = fs.openSync(lockPath, 'wx');
  } catch (_) {
    try {
      const st = fs.statSync(lockPath);
      if (Date.now() - st.mtimeMs > 2 * 3600 * 1000) { fs.unlinkSync(lockPath); lockFd = fs.openSync(lockPath, 'wx'); }
    } catch (_) {}
    if (lockFd === null) return { ok: false, error: 'busy' };
  }
  fs.writeSync(lockFd, String(Date.now())); fs.closeSync(lockFd);

  backupState.running = true;
  backupState.startedAt = Date.now();
  backupState.lastAttemptAt = Date.now();
  const started = Date.now();
  const stamp = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14);
  const finalName = 'backup-' + stamp + '.tar.gz';
  const tmpPath = path.join(dir, '.' + finalName + '.tmp');
  const finalPath = path.join(dir, finalName);
  let saveOffDone = false;

  try {
    log(reason === 'auto' ? 'অটো ব্যাকআপ শুরু হচ্ছে…' : 'ব্যাকআপ শুরু হচ্ছে…');
    let active = false;
    try { active = (await serviceInfo()).active; } catch (_) {}

    const items = BACKUP_ITEMS.filter((n) => fs.existsSync(path.join(mcDir, n)));
    for (const extra of (b.include || [])) {
      if (extra && fs.existsSync(path.join(mcDir, extra)) && !items.includes(extra)) items.push(extra);
    }
    if (!items.includes('world') && !items.includes('plugins')) {
      throw new Error('ব্যাকআপ করার কিছু পাওয়া যায়নি: ' + mcDir);
    }

    if (active && config.rcon && config.rcon.password) {
      const r1 = await rcon('save-off');
      if (r1.ok) saveOffDone = true;
      await rcon('save-all flush');
      await sleep(3000);
    }

    await new Promise((resolve, reject) => {
      execFile('tar', ['-czf', tmpPath, '-C', mcDir, '--'].concat(items), {
        timeout: 30 * 60 * 1000, maxBuffer: 1024 * 1024, windowsHide: true
      }, (err, so, se) => {
        if (err) reject(new Error(String(se || err.message || 'tar failed').trim().slice(0, 300)));
        else resolve();
      });
    });

    fs.renameSync(tmpPath, finalPath);

    const keep = Math.max(1, Math.min(60, Number(b.keep) || 7));
    for (const old of listBackups().slice(keep)) {
      try { fs.unlinkSync(path.join(dir, old.name)); } catch (_) {}
    }

    const st = fs.statSync(finalPath);
    const secs = Math.round((Date.now() - started) / 1000);
    backupState.lastResult = { ok: true, file: finalName, size: st.size, at: Date.now(), secs };
    markBackupDone();
    log('ব্যাকআপ তৈরি ✅ ' + finalName + ' (' + (st.size / 1048576).toFixed(1) + ' MB, ' + secs + 's)');
    return { ok: true, file: finalName, size: st.size };
  } catch (e) {
    try { fs.unlinkSync(tmpPath); } catch (_) {}
    backupState.lastResult = { ok: false, error: e.message, at: Date.now() };
    try { fs.writeFileSync(backupStatePath(), JSON.stringify({ lastDate: backupState.lastDate, lastResult: backupState.lastResult }, null, 2)); } catch (_) {}
    log('ব্যাকআপ ব্যর্থ ❌ ' + e.message);
    return { ok: false, error: e.message };
  } finally {
    if (saveOffDone) { try { await rcon('save-on'); } catch (_) {} }
    try { fs.unlinkSync(lockPath); } catch (_) {}
    backupState.running = false;
  }
}

let backupTicking = false;
async function backupTick() {
  if (backupTicking || backupState.running) return;
  const b = config.backup;
  if (!b || !b.enabled) return;
  backupTicking = true;
  try {
    const now = nowInTz(backupTz());
    if (backupState.lastDate === now.date) return;
    const n = toMin(now.hhmm), at = toMin(b.at || '03:15');
    const diff = (n - at + 1440) % 1440;
    if (diff >= 10) return; // scheduled window: 10 min after "at"
    if (Date.now() - backupState.lastAttemptAt < 120000) return; // retry throttle
    const r = await runBackup('auto');
    if (!r.ok && r.error === 'busy') backupState.lastAttemptAt = 0;
  } finally {
    backupTicking = false;
  }
}

/* ---------------- status ---------------- */

async function getStatus() {
  const [svc, ping, disk] = await Promise.all([
    serviceInfo(),
    pingServer(config.mcHost, config.mcPort),
    diskInfo()
  ]);
  const total = os.totalmem();
  const free = os.freemem();
  return {
    name: config.serverName,
    address: config.serverAddress,
    maxPlayers: config.maxPlayers,
    serviceActive: svc.active,
    online: !!ping,
    latency: ping ? ping.latency : null,
    version: ping ? ping.version : null,
    motd: ping ? ping.motd : null,
    players: ping ? ping.players : { online: 0, max: config.maxPlayers, sample: [] },
    system: {
      cpu: cpuPercent(),
      memUsed: total - free,
      memTotal: total,
      mcMem: svc.mcMem,
      disk,
      uptime: svc.uptime,
      hostname: os.hostname()
    },
    schedule: scheduleInfo(),
    backup: backupInfo(),
    activity: activity.slice(0, 8),
    now: Date.now()
  };
}

/* ---------------- http helpers ---------------- */

function json(res, code, data) {
  const body = JSON.stringify(data);
  res.writeHead(code, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'content-length': Buffer.byteLength(body)
  });
  res.end(body);
}

function readBody(req) {
  return new Promise((resolve) => {
    let data = '';
    req.on('data', (c) => { data += c; if (data.length > 1e6) req.destroy(); });
    req.on('end', () => { try { resolve(JSON.parse(data || '{}')); } catch (_) { resolve({}); } });
  });
}

function tailFile(file, lines, bytes = 65536) {
  try {
    const st = fs.statSync(file);
    const start = Math.max(0, st.size - bytes);
    const fd = fs.openSync(file, 'r');
    const buf = Buffer.alloc(st.size - start);
    fs.readSync(fd, buf, 0, buf.length, start);
    fs.closeSync(fd);
    return buf.toString('utf8').split(/\r?\n/).filter(Boolean).slice(-lines);
  } catch (_) { return []; }
}

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.json': 'application/json; charset=utf-8'
};

function serveStatic(res, pathname) {
  const rel = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
  const full = path.join(PUBLIC_DIR, path.normalize(rel));
  if (!full.startsWith(PUBLIC_DIR)) { res.writeHead(404); return res.end('not found'); }
  fs.readFile(full, (err, data) => {
    if (err) { res.writeHead(404, { 'content-type': 'text/plain' }); return res.end('not found'); }
    res.writeHead(200, {
      'content-type': MIME[path.extname(full).toLowerCase()] || 'application/octet-stream',
      'cache-control': 'no-cache'
    });
    res.end(data);
  });
}

/* ---------------- api ---------------- */

async function handleApi(req, res, url) {
  const p = url.pathname;

  if (req.method === 'GET' && p === '/api/status') {
    return json(res, 200, await getStatus());
  }

  if (req.method === 'POST' && p === '/api/power') {
    const body = await readBody(req);
    const action = body.action;
    if (['start', 'stop', 'restart'].includes(action)) {
      // return quickly, do the work in the background
      res.writeHead(202, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ ok: true, accepted: action }));
      setTimeout(() => { powerAction(action).catch((e) => log('power error: ' + e.message)); }, 50);
      return;
    }
    return json(res, 400, { error: 'invalid action' });
  }

  if (req.method === 'POST' && p === '/api/schedule') {
    const body = await readBody(req);
    const re = /^([01]\d|2[0-3]):[0-5]\d$/;
    if (body.stopAt && !re.test(body.stopAt)) return json(res, 400, { error: 'invalid stopAt' });
    if (body.startAt && !re.test(body.startAt)) return json(res, 400, { error: 'invalid startAt' });
    if (typeof body.enabled === 'boolean') config.schedule.enabled = body.enabled;
    if (body.stopAt) config.schedule.stopAt = body.stopAt;
    if (body.startAt) config.schedule.startAt = body.startAt;
    saveConfig();
    lastOff = null;
    log('শিডিউল আপডেট: ' + (config.schedule.enabled
      ? 'বন্ধ ' + config.schedule.stopAt + ' → চালু ' + config.schedule.startAt
      : 'বন্ধ'));
    return json(res, 200, { ok: true, schedule: scheduleInfo() });
  }

  if (req.method === 'POST' && p === '/api/backup') {
    const body = await readBody(req);
    if (body.action === 'now') {
      if (backupState.running) return json(res, 409, { error: 'already running' });
      res.writeHead(202, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ ok: true, accepted: 'backup' }));
      setTimeout(() => { runBackup('manual').catch((e) => log('backup error: ' + e.message)); }, 50);
      return;
    }
    return json(res, 400, { error: 'invalid action' });
  }

  if (req.method === 'POST' && p === '/api/backup/config') {
    const body = await readBody(req);
    const re = /^([01]\d|2[0-3]):[0-5]\d$/;
    if (body.at && !re.test(body.at)) return json(res, 400, { error: 'invalid at' });
    if (body.keep != null) {
      const k = Number(body.keep);
      if (!Number.isInteger(k) || k < 1 || k > 60) return json(res, 400, { error: 'invalid keep' });
      config.backup.keep = k;
    }
    if (typeof body.enabled === 'boolean') config.backup.enabled = body.enabled;
    if (body.at) config.backup.at = body.at;
    saveConfig();
    log('ব্যাকআপ সেটিংস: ' + (config.backup.enabled
      ? 'প্রতিদিন ' + config.backup.at + ', শেষ ' + config.backup.keep + 'টা রাখবে'
      : 'বন্ধ'));
    return json(res, 200, { ok: true, backup: backupInfo() });
  }

  if (req.method === 'POST' && p === '/api/backup/delete') {
    const body = await readBody(req);
    const name = String(body.name || '');
    if (!/^backup-[\w-]+\.tar\.gz$/.test(name)) return json(res, 400, { error: 'invalid name' });
    try {
      fs.unlinkSync(path.join(config.backup.dir, name));
      log('ব্যাকআপ মুছে ফেলা হয়েছে: ' + name);
      return json(res, 200, { ok: true });
    } catch (e) {
      return json(res, 404, { error: 'not found' });
    }
  }

  if (req.method === 'GET' && p === '/api/logs') {
    const lines = Math.min(300, Math.max(1, Number(url.searchParams.get('lines')) || 60));
    return json(res, 200, { lines: tailFile(config.logPath, lines) });
  }

  return json(res, 404, { error: 'not found' });
}

/* ---------------- server ---------------- */

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://localhost');
    if (url.pathname.startsWith('/api/')) return await handleApi(req, res, url);
    if (url.pathname === '/favicon.ico') { res.writeHead(204); return res.end(); }
    return serveStatic(res, url.pathname);
  } catch (e) {
    console.error('request error:', e);
    try { json(res, 500, { error: 'internal error' }); } catch (_) {}
  }
});

loadBackupState();

if (process.argv.includes('--backup')) {
  // one-shot CLI mode (for cron / manual use):  node server.js --backup
  runBackup('cli').then((r) => process.exit(r.ok ? 0 : 1));
} else {
  const PORT = Number(config.dashboard.port) || 8080;
  server.listen(PORT, '0.0.0.0', () => {
    console.log('mcdash running on http://0.0.0.0:' + PORT);
    log('ড্যাশবোর্ড চালু হয়েছে ✅');
  });

  setInterval(() => { scheduleTick().catch((e) => console.error('schedule error:', e)); }, 30000);
  setInterval(() => { backupTick().catch((e) => console.error('backup tick error:', e)); }, 30000);
  setTimeout(() => {
    scheduleTick().catch(() => {});
    backupTick().catch(() => {});
  }, 4000);

  process.on('SIGTERM', () => { server.close(() => process.exit(0)); });
  process.on('SIGINT', () => { server.close(() => process.exit(0)); });
  process.on('uncaughtException', (e) => console.error('uncaught:', e));
  process.on('unhandledRejection', (e) => console.error('unhandled rejection:', e));
}

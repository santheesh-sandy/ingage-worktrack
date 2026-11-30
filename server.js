'use strict';
/* Work Tracker backend — Node 18+.  Run: node server.js  (no packages needed; data is saved in ./data)
   On Vercel (or anywhere files are not kept) set DATABASE_URL to a Postgres database and run "npm install" so the "pg" package is there. */
const http = require('http'), fs = require('fs'), path = require('path'), crypto = require('crypto');

const PORT = +process.env.PORT || 3000, HOST = process.env.HOST || '0.0.0.0';
const DATA = process.env.DATA_DIR || path.join(__dirname, 'data');
const DB_FILE = path.join(DATA, 'db.json'), HTML = path.join(__dirname, 'index.html');
const PG_URL = process.env.DATABASE_URL || process.env.POSTGRES_URL || '', PGM = !!PG_URL, NODB = !!process.env.VERCEL && !PGM; /* NODB: on Vercel but no database connected yet */ /* Postgres mode: data lives in the database, not in data/db.json */
const MAX_BODY = 30 * 1024 * 1024, SECURE = process.env.COOKIE_SECURE === '1' || !!process.env.VERCEL;
const DEMO = process.argv.includes('--demo') || process.env.DEMO === '1';
const MEET_URL = (process.env.MEET_URL || 'https://meet.jit.si/').replace(/\/?$/, '/'); /* base address for the video rooms created for calls and meetings */
const RING_MS = +process.env.CALL_RING_MS || 60000;
const SOUNDS = process.env.SOUNDS_DIR || path.join(__dirname, 'sounds'); /* optional: drop call.mp3 / meeting.mp3 / notification.mp3 / ringback.mp3 here to replace the built-in sounds */
const SOUND_KEYS = { n: 'notification', m: 'meeting', k: 'call', b: 'ringback' }, SOUND_TYPES = { mp3: 'audio/mpeg', ogg: 'audio/ogg', wav: 'audio/wav', m4a: 'audio/mp4' };
function soundFiles() { const out = {}; Object.keys(SOUND_KEYS).forEach(k => { for (const ext of Object.keys(SOUND_TYPES)) { const f = SOUND_KEYS[k] + '.' + ext; try { if (fs.statSync(path.join(SOUNDS, f)).isFile()) { out[k] = '/sounds/' + f; break; } } catch (e) {} } }); return out; }
/* live connection: tells open browsers the moment something changes and at the top of every minute, so calls and meetings ring on time even when the tab is in the background (browsers slow down background timers, but not network events) */
const streams = new Set(); let bt = 0;
/* ---------- who is online: open live connection or recent activity = online; each person can also choose Available / Busy / Away / Appear offline ---------- */
const PRES_TTL = +process.env.PRES_TTL_MS || 45000, seen = {}, autoAway = {}; let lastPres = '';
function inCall(id) { return (S().K || []).some(k => k.st === 'Active' && (k.by === id || (k.r && k.r[id] && k.r[id].s === 'acc'))); }
function presenceMap() {
  const n = Date.now(), live = new Set([...streams].map(c => c.id)), out = {};
  S().E.forEach(e => { if (e.status !== 'Active') return; const id = e.id, on = live.has(id) || (seen[id] && n - seen[id] < PRES_TTL), m = (DB.pres || {})[id] || 'available';
    let c = 'o'; if (on && m !== 'offline') c = m === 'busy' ? 'b' : m === 'away' ? 'y' : inCall(id) ? 'c' : autoAway[id] ? 'y' : 'a';
    out[id] = c === 'o' ? ['o', seen[id] || 0] : [c, 0]; });
  return out;
}
function pushPres(force) { const sig = JSON.stringify(presenceMap()); if (force || sig !== lastPres) { lastPres = sig; bcast('pr', sig); } }
function bcast(ev, data) { for (const c of streams) { try { c.res.write('event: ' + ev + '\ndata: ' + (data == null ? '' : data) + '\n\n'); } catch (e) { streams.delete(c); } } } /* how long a call rings before it counts as missed */
const ROLES = ['Admin', 'Manager', 'Program Manager', 'Team Lead', 'HR', 'CEO', 'Employee'];
const HR_ROLES = ['Program Manager', 'Team Lead', 'Employee']; /* people HR may add and edit */
const PHOTO_MAX = 400 * 1024; /* largest profile photo kept (the browser shrinks photos to 256 px first) */
const BOSS = r => ['Admin', 'Manager', 'Program Manager', 'Team Lead', 'CEO'].includes(r);
const DEFPW = { Admin: 'admin123', Manager: 'manager123', 'Program Manager': 'program123', 'Team Lead': 'lead123', HR: 'hr123', CEO: 'ceo123', Employee: 'emp123' };

/* Company holiday list 2025 (from the official PDF). Admin/HR can add or remove dates in the Holidays page. r:1 = restricted holiday */
const HOLIDAYS = [
  ['2025-01-01', "New Year's Day", 'Festival', 0], ['2025-01-14', 'Pongal', 'Festival', 0], ['2025-01-15', 'Maatu Pongal / Thiruvalluvar Day', 'Festival', 0],
  ['2025-04-14', 'Tamil New Year', 'Festival', 0], ['2025-05-01', 'May Day', 'National', 0], ['2025-08-15', 'Independence Day', 'National', 0],
  ['2025-10-02', 'Gandhi Jayanti / Vijaya Dashami', 'National', 0], ['2025-10-20', 'Diwali', 'Festival', 0], ['2025-12-25', 'Christmas Day', 'Festival', 0],
  ['2025-03-31', 'Ramzan / Idul Fitr', 'Festival', 1], ['2025-04-18', 'Good Friday', 'Festival', 1], ['2025-06-07', 'Bakrid / Eid al Adha', 'Festival', 1],
  ['2025-08-27', 'Ganesh Chaturthi', 'Festival', 1], ['2025-10-01', 'Ayudha Pooja', 'Festival', 1]
].map((h, i) => ({ id: i + 1, d: h[0], n: h[1], t: h[2], r: h[3] }));

if (!PGM && !NODB) fs.mkdirSync(DATA, { recursive: true });
const today = () => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
const clone = o => JSON.parse(JSON.stringify(o));
const sha = s => crypto.createHash('sha256').update(s).digest('hex');
const mkHash = (pw, salt) => crypto.scryptSync(String(pw), salt, 32).toString('hex');
const same = (a, b) => { const x = Buffer.from(a), y = Buffer.from(b); return x.length === y.length && crypto.timingSafeEqual(x, y) };

/* ---------- database ---------- */
let DB;
function seed() {
  const j = today();
  DB = { v: 1, auth: {}, sessions: {}, state: { E: [], T: [], A: {}, PJ: [], L: [], P: [], N: [], C: [], H: clone(HOLIDAYS), CO: [], M: [], K: [],
    pol: { notice: 2, maxConsec: 5, sickCert: 3, types: [
      { n: 'Casual Leave', q: 12, d: 'Planned personal leave. Apply in advance.' },
      { n: 'Sick Leave', q: 12, d: 'Illness or medical care. Certificate needed for long absences.' },
      { n: 'Earned Leave', q: 15, d: 'Planned vacation. Apply at least 7 days ahead.' },
      { n: 'Emergency Leave', q: 3, d: 'Urgent situations. Can be applied the same day.' },
      { n: 'Compensatory Off', q: 0, co: 1, d: 'Earned by working on a holiday or Sunday. Claim it in Leave, then take it as a day off within 90 days.' },
      { n: 'Loss of Pay', q: 0, d: 'Unpaid leave when the balance is used up.' }] } } };
  const add = (id, name, u, role, mgr, dept, desig) => {
    DB.state.E.push({ id, name, dept, desig, email: u + '@ingage.in', phone: '', mode: 'Onsite', work: '', u, role, mgr, status: 'Active', joined: j });
    setPw(id, DEFPW[role], true);
  };
  add(1, 'Admin', 'admin', 'Admin', 0, 'Operations', 'Administrator');
  if (DEMO) {
    add(2, 'Meera Manager', 'manager', 'Manager', 1, 'Operations', 'Manager');
    add(3, 'Prakash PM', 'program', 'Program Manager', 2, 'Development', 'Program Manager');
    add(4, 'Lakshmi Lead', 'lead', 'Team Lead', 3, 'Development', 'Team Lead');
    add(5, 'Eswar Employee', 'emp', 'Employee', 4, 'Development', 'Developer');
    add(6, 'Hema HR', 'hr', 'HR', 1, 'HR', 'HR Executive');
    add(7, 'Chandra CEO', 'ceo', 'CEO', 1, 'Operations', 'Chief Executive Officer');
  }
  save(true);
}
/* Real team (from the live site). Added automatically on first run, or when the database only has the admin. */
const TEAM = [
  ['Babu', 'babu', 'Manager', 'manager123', 'Operations', 'Manager', 'admin'],
  ['Jeyaram', 'jeyaram', 'Program Manager', 'lead123', 'Development', 'Program Manager', 'babu'],
  ['Abishek V', 'abishek', 'Team Lead', 'lead123', 'Development', 'Team Lead', 'jeyaram'],
  ['CEO', 'ceo', 'CEO', 'ceo123', 'Operations', 'Chief Executive Officer', 'admin'],
  ['HR', 'hr', 'HR', 'hr123', 'HR', 'HR Executive', 'admin'],
  ...['Abinesh', 'Madhan', 'Silambarasan', 'Deepika', 'Dhivya', 'Divya', 'Gunaseelan', 'Pooja', 'Rajashree', 'Santheesh', 'Pavithra']
    .map(n => [n, n.toLowerCase(), 'Employee', 'emp123', 'Development', 'Team Member', 'abishek'])
];
function seedTeam() {
  const E = DB.state.E, j = today();
  const admin = E.find(e => e.u === 'admin'); if (admin) admin.name = 'Sri Harsha';
  TEAM.forEach(([name, u, role, pw, dept, desig, boss]) => {
    if (E.some(e => e.u === u)) return;
    const id = Math.max(0, ...E.map(e => e.id)) + 1, b = E.find(e => e.u === boss);
    E.push({ id, name, dept, desig, email: u + '@ingage.in', phone: '', mode: 'Onsite', work: '', u, role, mgr: b ? b.id : 1, status: 'Active', joined: j });
    setPw(id, pw, true);
  });
  DB.seeded = true; save(true);
}
/* Added later – applied to an existing database on start-up, only when the username is not already there. */
const TEAM2 = [
  ['Bhargavi', 'bhargavi', 'Team Lead', 'lead123', 'Development', 'Team Lead', 'jeyaram'],
  ['Pradeepa', 'pradeepa', 'Employee', 'emp123', 'Development', 'Team Member', 'bhargavi'],
  ['Pooja V', 'poojav', 'Employee', 'emp123', 'Development', 'Team Member', 'bhargavi'],
  ['Selvakumar', 'selvakumar', 'Team Lead', 'lead123', 'Development', 'Team Lead', 'jeyaram'],
  ['Visnupriya', 'visnupriya', 'Employee', 'emp123', 'Development', 'Team Member', 'selvakumar']
];
function ensureTeam2() {
  const E = DB.state.E, j = today(); let n = 0;
  TEAM2.forEach(([name, u, role, pw, dept, desig, boss]) => {
    if (E.some(e => e.u === u)) return;
    const id = Math.max(0, ...E.map(e => e.id)) + 1, b = E.find(e => e.u === boss) || E.find(e => e.u === 'jeyaram') || E.find(e => e.role === 'Admin');
    E.push({ id, name, dept, desig, email: u + '@ingage.in', phone: '', mode: 'Onsite', work: '', u, role, mgr: b ? b.id : 1, status: 'Active', joined: j });
    setPw(id, pw, true); n++;
  });
  if (n) { DB.v = (DB.v || 0) + 1; save(true); console.log('  Added ' + n + ' team member(s): Bhargavi, Pradeepa, Pooja V, Selvakumar, Visnupriya'); }
}
function setPw(id, pw, def) { const salt = crypto.randomBytes(16).toString('hex'); DB.auth[id] = { salt, hash: mkHash(pw, salt), def: !!def }; }
function normalize() { DB.sessions = DB.sessions || {}; DB.auth = DB.auth || {}; if (!Array.isArray(DB.state.H)) { DB.state.H = clone(HOLIDAYS); DB.v = (DB.v || 0) + 1; } if (!Array.isArray(DB.state.CO)) DB.state.CO = []; if (!Array.isArray(DB.state.M)) DB.state.M = []; if (!Array.isArray(DB.state.K)) DB.state.K = []; DB.pres = DB.pres || {}; const ty = DB.state.pol && DB.state.pol.types; if (Array.isArray(ty) && !ty.some(t => t.co || t.n === 'Compensatory Off')) { const i = ty.findIndex(t => t.n === 'Loss of Pay'); ty.splice(i < 0 ? ty.length : i, 0, { n: 'Compensatory Off', q: 0, co: 1, d: 'Earned by working on a holiday or Sunday. Claim it in Leave, then take it as a day off within 90 days.' }); DB.v = (DB.v || 0) + 1; } }
function load() {
  try { DB = JSON.parse(fs.readFileSync(DB_FILE, 'utf8')); normalize(); }
  catch (e) { if (fs.existsSync(DB_FILE)) { fs.copyFileSync(DB_FILE, DB_FILE + '.corrupt-' + Date.now()); console.error('db.json unreadable — backed up and starting fresh'); } seed(); }
}
let st = 0, dirty = false;
function save(now) {
  dirty = true; if (PGM) return; /* Postgres mode: written at the end of the request */
  if (!bt) bt = setTimeout(() => { bt = 0; bcast('v', DB.v); }, 40);
  const w = () => { st = 0; const t = DB_FILE + '.tmp'; fs.writeFileSync(t, JSON.stringify(DB)); fs.renameSync(t, DB_FILE); };
  if (now) { clearTimeout(st); return w(); }
  if (!st) st = setTimeout(w, 250);
}
function prepare() { DB.pres = DB.pres || {}; if (!DEMO && !DB.seeded && DB.state.E.length <= 1) seedTeam(); if (!DEMO) ensureTeam2(); }
if (!PGM && !NODB) { load(); prepare(); }

/* ---------- files & profile photos: kept apart from the main data so every update stays small ---------- */
const BLOBS = path.join(DATA, 'blobs'), gone = [];
const bfile = (kind, key) => path.join(BLOBS, kind + '-' + String(key).replace(/[^a-zA-Z0-9_-]/g, ''));
const dataUrl = d => /^data:([^;,]+)(?:;[^,]*)?;base64,([\s\S]*)$/.exec(d || '');
async function blobGet(kind, key) {
  if (PGM) { const r = await pgq('select ty, data from wt_blobs where kind = $1 and k = $2', [kind, String(key)]); return r.rows[0] ? { ty: r.rows[0].ty, b: r.rows[0].data } : null; }
  try { const f = bfile(kind, key); return { ty: fs.readFileSync(f + '.type', 'utf8'), b: fs.readFileSync(f) }; } catch (e) { return null; }
}
async function blobPut(kind, key, ty, b) {
  if (PGM) return pgq('insert into wt_blobs (kind, k, ty, data) values ($1, $2, $3, $4) on conflict (kind, k) do update set ty = excluded.ty, data = excluded.data', [kind, String(key), ty, b]);
  fs.mkdirSync(BLOBS, { recursive: true }); const f = bfile(kind, key); fs.writeFileSync(f, b); fs.writeFileSync(f + '.type', ty);
}
async function blobDel(kind, key) {
  if (PGM) return pgq('delete from wt_blobs where kind = $1 and k = $2', [kind, String(key)]);
  const f = bfile(kind, key); try { fs.unlinkSync(f); } catch (e) {} try { fs.unlinkSync(f + '.type'); } catch (e) {}
}
/* attached files arrive inside the data (as data: addresses); move them to the file store and point to /api/file/<key> instead */
async function extFiles() {
  const todo = []; (function walk(o) { if (!o || typeof o !== 'object') return; if (Array.isArray(o)) return o.forEach(walk);
    if (typeof o.d === 'string' && typeof o.n === 'string' && o.d.startsWith('data:')) todo.push(o); else Object.keys(o).forEach(k => walk(o[k])); })(DB.state);
  for (const f of todo) { const m = dataUrl(f.d); if (m) { const key = sha(f.d).slice(0, 40); await blobPut('file', key, m[1], Buffer.from(m[2], 'base64')); f.u = '/api/file/' + key; } delete f.d; }
  if (todo.length) save(); return todo.length;
}
/* older data kept photos and files inside db.json */
async function migrate() {
  if (DB.photos) { for (const id of Object.keys(DB.photos)) { const m = dataUrl(DB.photos[id]); if (m) await blobPut('photo', id, m[1], Buffer.from(m[2], 'base64')); } delete DB.photos; save(); }
  const n = await extFiles(); if (n && !PGM) console.log('  Moved ' + n + ' attached file(s) out of db.json into ' + BLOBS);
}

/* ---------- Postgres mode: one row holds the data; a request that changes things locks it, so two saves never overwrite each other ---------- */
let pool = null, pgc = null, rev = -1, seenRow = {}, pq = Promise.resolve();
function pgq(sql, args) { return (pgc || pool).query(sql, args); }
const DDL = `create table if not exists wt_store (k text primary key, rev bigint not null, data jsonb not null, at timestamptz not null default now());
create table if not exists wt_blobs (kind text not null, k text not null, ty text not null, data bytea not null, primary key (kind, k));
create table if not exists wt_seen (id int primary key, t bigint not null default 0, away boolean not null default false);
alter table wt_store enable row level security; alter table wt_blobs enable row level security; alter table wt_seen enable row level security;`;
async function pgInit() {
  if (pool) return;
  const { Pool } = require('pg'), url = PG_URL.replace(/([?&])sslmode=[^&]*&?/, '$1').replace(/[?&]$/, ''), local = /@(localhost|127\.0\.0\.1)[:/]/.test(url);
  const p = new Pool({ connectionString: url, max: 3, idleTimeoutMillis: 10000, ssl: local ? false : { rejectUnauthorized: false } });
  try { await p.query(DDL); } catch (e) { await new Promise(r => setTimeout(r, 300)); await p.query(DDL); } /* two cold starts at once can clash on "create table" */
  if (!(await p.query("select 1 from wt_store where k = 'db'")).rows.length) {
    seed(); prepare(); await p.query("insert into wt_store (k, rev, data) values ('db', 1, $1) on conflict (k) do nothing", [JSON.stringify(DB)]);
    console.log('  New database: first login admin / admin123');
  }
  pool = p;
}
function capture() {
  let code = 200, fin; const hdr = {}, chunks = [], done = new Promise(r => { fin = r; });
  const res = { headersSent: false, writeHead(c, h) { code = c; Object.assign(hdr, h || {}); return res; }, setHeader(k, v) { hdr[k] = v; }, write(b) { chunks.push(Buffer.from(b)); return true; }, end(b) { if (b) chunks.push(Buffer.from(b)); fin(); }, on() {} };
  return { res, done, flush(real) { real.writeHead(code, hdr); real.end(Buffer.concat(chunks)); } };
}
function pgHandler(req, res) { const run = pq.then(() => pgReq(req, res)); pq = run.catch(() => {}); return run; } /* one request at a time per server copy */
async function pgReq(req, res) {
  try { await pgInit(); } catch (e) { console.error('database', e.message); return send(res, 503, { error: 'The database is not reachable right now. Please try again in a minute.' }); }
  const write = req.method === 'POST', out = capture(), c = await pool.connect(); let ok = false; pgc = c;
  try {
    await c.query('begin');
    const r = await c.query("select rev, case when rev <> $1 then data end as data from wt_store where k = 'db'" + (write ? ' for update' : ''), [rev]);
    dirty = false; rev = +r.rows[0].rev;
    if (r.rows[0].data) { DB = r.rows[0].data; normalize(); await migrate(); } /* migrate: data copied in from an older db.json */
    Object.keys(seen).forEach(k => delete seen[k]); Object.keys(autoAway).forEach(k => delete autoAway[k]); seenRow = {};
    (await c.query('select id, t, away from wt_seen')).rows.forEach(x => { seen[x.id] = +x.t; if (x.away) autoAway[x.id] = 1; seenRow[x.id] = { t: +x.t, a: x.away }; });
    await handle(req, out.res);
    await Promise.race([out.done, new Promise(r => setTimeout(r, 15000))]);
    if (dirty) {
      const u = await c.query("update wt_store set data = $1, rev = rev + 1, at = now() where k = 'db' and rev = $2 returning rev", [JSON.stringify(DB), rev]);
      rev = u.rows.length ? +u.rows[0].rev : -1; /* -1: a read that tidied up lost to a save made meanwhile; the save wins and we reload next time */
    }
    for (const id of Object.keys(seen)) { const o = seenRow[id], a = !!autoAway[id]; if (!o || seen[id] - o.t > Math.min(10000, PRES_TTL / 3) || o.a !== a) await c.query('insert into wt_seen (id, t, away) values ($1, $2, $3) on conflict (id) do update set t = greatest(wt_seen.t, excluded.t), away = excluded.away', [+id, seen[id], a]); }
    await c.query('commit'); ok = true;
  } catch (e) { try { await c.query('rollback'); } catch (_) {} rev = -1; console.error(e); }
  finally { pgc = null; c.release(); }
  if (ok) out.flush(res); else send(res, 500, { error: 'Could not save. Please try again.' });
}

/* ---------- helpers ---------- */
const S = () => DB.state;
const emp = id => S().E.find(e => e.id === +id);
function subs(id) { const out = [], q = [id]; while (q.length) { const x = q.shift(); S().E.forEach(e => { if (e.mgr === x && e.role !== 'Admin' && !out.includes(e.id)) { out.push(e.id); q.push(e.id); } }); } return out; }
const strip = e => { const c = Object.assign({}, e); delete c._pw; delete c._cur; return c; };
function view(u) {
  const s = S(), all = u.role !== 'Employee', A = {};
  if (all) Object.assign(A, s.A); else Object.keys(s.A).forEach(d => { if (s.A[d][u.id]) A[d] = { [u.id]: s.A[d][u.id] }; });
  return { E: s.E.map(strip), T: s.T, A, PJ: s.PJ, H: s.H || [], CO: (s.CO || []).filter(c => all || c.emp === u.id), pol: s.pol,
    L: s.L.filter(l => all || l.emp === u.id || l.alt === u.id), M: (s.M || []).filter(m => m.by === u.id || (m.inv || []).includes(u.id)), K: (s.K || []).filter(k => k.by === u.id || (k.to || []).includes(u.id)), P: s.P.filter(p => all || p.emp === u.id),
    N: s.N.filter(n => n.to === u.id), C: s.C.filter(c => (c.m || []).includes(u.id)) };
}

/* ---------- sessions & rate limit ---------- */
function newSession(id, remember) {
  const tok = crypto.randomBytes(32).toString('hex');
  DB.sessions[sha(tok)] = { id, exp: Date.now() + (remember ? 30 : 1) * 864e5 }; save(); return tok;
}
function userOf(req) {
  const m = /(?:^|;\s*)sid=([a-f0-9]{64})/.exec(req.headers.cookie || ''); if (!m) return null;
  const s = DB.sessions[sha(m[1])]; if (!s) return null;
  if (s.exp < Date.now()) { delete DB.sessions[sha(m[1])]; return null; }
  const u = emp(s.id); return u && u.status === 'Active' ? u : null;
}
const tries = new Map();
function limited(k) { const t = tries.get(k); return t && t.n >= 8 && Date.now() - t.t < 6e5; }
function fail(k) { const t = tries.get(k); if (!t || Date.now() - t.t > 6e5) tries.set(k, { n: 1, t: Date.now() }); else t.n++; }
setInterval(() => { const n = Date.now(); Object.keys(DB.sessions).forEach(k => { if (DB.sessions[k].exp < n) delete DB.sessions[k]; }); tries.forEach((v, k) => { if (n - v.t > 6e5) tries.delete(k); }); }, 36e5).unref();

/* ---------- calls: a ringing call that nobody answers becomes a missed call (checked whenever anyone loads or saves) ---------- */
function missCall(k, n) {
  const s = S(); k.st = 'Missed'; k.end = n;
  (k.to || []).forEach(i => { if (k.r && k.r[i]) return; s.N.unshift({ id: crypto.randomBytes(6).toString('hex'), to: i, tx: 'Missed call from ' + ((emp(k.by) || {}).name || 'someone'), at: n, rd: 0, p: 'calls', s: '', ty: 'call', k: 'mc:' + k.id }); });
}
function sweepCalls() {
  const s = S(), n = Date.now(); let ch = false; s.K = s.K || [];
  s.K.forEach(k => {
    if (k.st === 'Ringing' && n - k.at > RING_MS) { missCall(k, n); ch = true; }
    else if (k.st === 'Active' && n - (k.ac || k.at) > 6 * 36e5) { k.st = 'Ended'; k.end = n; ch = true; }
  });
  const keep = s.K.filter(k => n - k.at < 30 * 864e5); if (keep.length !== s.K.length) { s.K = keep; ch = true; }
  if (s.K.length > 3000) { s.K.sort((a, b) => b.at - a.at); s.K.length = 3000; ch = true; }
  if (s.N.length > 4000) s.N.length = 4000;
  if (ch) { DB.v++; save(); }
}

/* ---------- patch application with permission checks ---------- */
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
function applyPatch(u, P) {
  const s = S(), msgs = []; let ch = false;
  const deny = m => { if (!msgs.includes(m)) msgs.push(m); };
  const isAdmin = u.role === 'Admin', hr = u.role === 'HR', boss = BOSS(u.role), mine = subs(u.id), approver = isAdmin || u.role === 'Manager';
  const list = (c, k) => ({ up: (P[c] && Array.isArray(P[c].up) ? P[c].up : []).filter(x => x && typeof x === 'object' && x[k] != null), del: P[c] && Array.isArray(P[c].del) ? P[c].del : [] });
  const put = (arr, k, inc) => { const i = arr.findIndex(x => x[k] == inc[k]); if (i < 0) { arr.push(inc); ch = true; } else if (!eq(arr[i], inc)) { arr[i] = inc; ch = true; } };
  const drop = (arr, k, key) => { const i = arr.findIndex(x => String(x[k]) === String(key)); if (i >= 0) { arr.splice(i, 1); ch = true; } };

  /* employees */
  { const { up, del } = list('E', 'id');
    up.forEach(raw => {
      const id = +raw.id, ex = s.E.find(e => e.id === id), self = id === u.id; if (!id) return;
      if (!ex) {
        if (!isAdmin && !(hr && HR_ROLES.includes(raw.role))) return deny('Only an admin can add people.');
        const un = String(raw.u || '').trim(); if (!raw.name || !un) return deny('Name and username are required.');
        if (s.E.some(e => String(e.u).toLowerCase() === un.toLowerCase())) return deny('That username is already taken.');
        const e = strip(raw); delete e.pv; e.id = id; e.u = un; e.role = ROLES.includes(raw.role) ? raw.role : 'Employee'; e.status = 'Active'; e.mgr = +raw.mgr || 0;
        s.E.push(e); setPw(id, String(raw._pw || DEFPW[e.role]).slice(0, 100), true); ch = true; return;
      }
      const hrEdit = !isAdmin && !self && hr && HR_ROLES.includes(ex.role);
      if (!isAdmin && !self && !hrEdit) return deny("You can't edit this person.");
      const inc = strip(raw); inc.id = id; if (ex.pv) inc.pv = ex.pv; else delete inc.pv; /* the photo version is set only by /api/photo */
      if (raw._pw) {
        const pw = String(raw._pw);
        if (pw.length < 6) return deny('Password must be at least 6 characters.');
        if (self) { const a = DB.auth[id]; if (!a || !same(mkHash(raw._cur || '', a.salt), a.hash)) return deny('Your current password is wrong.'); }
        setPw(id, pw.slice(0, 100), !self); ch = true;
      }
      if (!isAdmin && !hrEdit) { ['phone', 'email', 'mode', 'work'].forEach(k => { if (k in inc && inc[k] !== ex[k]) { ex[k] = String(inc[k]).slice(0, 200); ch = true; } }); return; }
      const un = String(inc.u || ex.u || '').trim(); inc.u = un;
      if (!un || s.E.some(e => e.id !== id && String(e.u).toLowerCase() === un.toLowerCase())) return deny('That username is already taken.');
      if (!ROLES.includes(inc.role) || (hrEdit && !HR_ROLES.includes(inc.role))) inc.role = ex.role;
      if (self) { inc.role = ex.role; inc.status = ex.status; }
      if (!eq(ex, inc)) { Object.keys(ex).forEach(k => delete ex[k]); Object.assign(ex, inc); ch = true; }
    });
    del.forEach(k => { if (!isAdmin || +k === 1 || +k === u.id) return deny("That person can't be removed."); drop(s.E, 'id', k); delete DB.auth[k]; gone.push(k); });
  }
  /* tasks */
  { const { up, del } = list('T', 'id');
    const APPROVER = r => ['Manager', 'Program Manager', 'Team Lead', 'Admin', 'CEO'].includes(r);
    const canSelf = r => !['Admin', 'CEO', 'HR'].includes(r);
    const TST = ['Approval', 'Pending', 'Accepted', 'In Progress', 'On Hold', 'Completed', 'Rejected'];
    const inScope = id => { const e = s.E.find(x => x.id === +id); return !!e && e.status === 'Active' && (isAdmin || u.role === 'CEO' || mine.includes(e.id)); };
    const pushN = (to, tx, ty) => { if (!to || +to === u.id) return; s.N.unshift({ id: crypto.randomBytes(6).toString('hex'), to: +to, tx, at: Date.now(), rd: 0, p: 'my', s: '', ty: ty || 'task', k: '' }); ch = true; };
    const stamp = () => today() + ' ' + new Date().toTimeString().slice(0, 5);
    up.forEach(inc => {
      let moved = 0;
      if (inc.st != null && !TST.includes(inc.st)) return deny('Unknown task status.');
      const ex = s.T.find(t => t.id == inc.id);
      if (!ex) {
        /* self-assigned work: anyone (except Admin/CEO/HR) may ask an approver to take on a task for themselves */
        delete inc.hist;
        if (inc.self && +inc.emp === u.id) {
          if (!canSelf(u.role)) return deny("Your role can't self-assign work.");
          const ap = emp(inc.ap || inc.by);
          if (!ap || ap.id === u.id || ap.status !== 'Active' || !APPROVER(ap.role)) return deny('Choose a manager to approve your self-assigned work.');
          inc.emp = u.id; inc.self = 1; inc.ap = ap.id; inc.by = ap.id; inc.st = 'Approval';
          return put(s.T, 'id', inc);
        }
        if (!boss) return deny("Only managers can assign tasks.");
        if (!inScope(inc.emp)) return deny('You can only assign tasks to people in your own team.');
        inc.emp = +inc.emp; inc.st = 'Pending'; inc.by = u.id; return put(s.T, 'id', inc);
      }
      const owner = ex.emp === u.id, cmd = isAdmin || u.role === 'CEO' || ex.by === u.id || mine.includes(ex.emp);
      if (!owner && !cmd) return deny("You can't change that task.");
      /* putting work on hold / resuming it */
      if (inc.st === 'On Hold' && ex.st !== 'On Hold' && !['Accepted', 'In Progress'].includes(ex.st)) return deny('Only accepted or in-progress work can be put on hold.');
      if (!cmd) {
        inc.emp = ex.emp; inc.by = ex.by;
        if (ex.st === 'On Hold' && !['On Hold', 'Accepted', 'In Progress'].includes(inc.st)) return deny('Resume this task before changing it.');
        /* the person doing the work cannot rewrite what was asked of them */
        if (!(ex.self && ['Approval', 'Rejected'].includes(ex.st))) ['title', 'project', 'pri', 'due', 'hrs', 'inst'].forEach(k => { inc[k] = ex[k]; });
        if (ex.self) { inc.self = ex.self; inc.ap = ex.ap;
          /* the owner can never approve their own request: Approval is only left by the approver, Rejected can only go back to Approval */
          if (ex.st === 'Approval' && inc.st !== 'Approval') return deny("You can't approve your own request.");
          if (ex.st === 'Rejected' && inc.st !== 'Rejected' && inc.st !== 'Approval') return deny("This work wasn't approved.");
        }
      } else {
        if (inc.by !== ex.by && +inc.by !== u.id) inc.by = ex.by;
        if (+inc.emp !== ex.emp) {
          /* reassigned to someone else: the new person must be in scope, the old person is told */
          if (!inScope(inc.emp)) return deny('You can only assign tasks to people in your own team.');
          inc.emp = +inc.emp; inc.pf = ex.emp; delete inc.self; delete inc.ap; moved = 1;
          /* the trail of who had the task is written here, never trusted from the browser */
          const trail = Array.isArray(ex.hist) && ex.hist.length ? ex.hist.slice() : [{ k: 'assign', at: (ex.ev && ex.ev.as) || stamp(), by: ex.by, to: ex.emp, pr: 0 }];
          trail.push({ k: 'reassign', at: stamp(), by: u.id, from: ex.emp, to: inc.emp, rs: String(inc.rs || '').slice(0, 200), st: ex.st, pr: ex.pr || 0 });
          inc.hist = trail.slice(-50);
          const nm = emp(inc.emp).name, why = inc.rs ? ' Reason: ' + String(inc.rs).slice(0, 200) : '';
          pushN(ex.emp, u.name + ' reassigned your task “' + ex.title + '” to ' + nm + '.' + why, 'warn');
          pushN(inc.emp, u.name + ' reassigned a task to you: ' + inc.title + ' (due ' + inc.due + ')', 'task');
        } else if (u.id !== ex.emp) {
          const ch2 = []; if (inc.due !== ex.due) ch2.push('deadline ' + ex.due + ' → ' + inc.due);
          if (inc.pri !== ex.pri) ch2.push('priority ' + ex.pri + ' → ' + inc.pri);
          if (inc.title !== ex.title) ch2.push('new title “' + inc.title + '”');
          if (inc.project !== ex.project) ch2.push('project ' + ex.project + ' → ' + inc.project);
          if (inc.hrs !== ex.hrs) ch2.push('estimate ' + ex.hrs + ' → ' + inc.hrs + ' hrs');
          if ((inc.inst || '') !== (ex.inst || '')) ch2.push('instructions changed');
          if (ch2.length) pushN(ex.emp, u.name + ' updated your task “' + ex.title + '”: ' + ch2.join(', '), 'warn');
        }
      }
      if (!moved) { if (ex.hist) inc.hist = ex.hist; else delete inc.hist; }
      put(s.T, 'id', inc);
    });
    del.forEach(k => { const ex = s.T.find(t => String(t.id) === String(k));
      if (!ex) return;
      if (isAdmin || u.role === 'CEO' || ex.by === u.id) drop(s.T, 'id', k);
      else if (ex.self && ex.emp === u.id && ['Approval', 'Rejected'].includes(ex.st)) drop(s.T, 'id', k); /* withdraw own request */
      else deny("You can't delete that task."); });
  }
  /* projects: name, description, deadline, who set it up, optional team members. Renaming carries the tasks with it. */
  { const { up, del } = list('PJ', 'n'), PJ = s.PJ, lc = x => String(x).toLowerCase();
    up.forEach(raw => {
      if (!boss) return deny('Only managers can edit projects.');
      const n = String(raw.n || '').trim().slice(0, 80); if (!n) return deny('Enter a project name.');
      const ro = raw.ro ? String(raw.ro) : '', old = ro && ro !== n ? PJ.find(p => p.n === ro) : null;
      const exact = PJ.find(p => p.n === n);
      if (PJ.some(p => lc(p.n) === lc(n) && p !== exact && p !== old) || (old && exact)) return deny('That project already exists.');
      const prev = PJ.find(p => p.n === n) || old || {};
      const inc = Object.assign({}, raw, { n, d: String(raw.d == null ? '—' : raw.d).slice(0, 300) || '—', due: /^\d{4}-\d{2}-\d{2}$/.test(String(raw.due || '')) ? raw.due : '',
        by: prev.by || +raw.by || u.id, mem: (Array.isArray(raw.mem) ? raw.mem : []).map(Number).filter((i, x, a) => s.E.some(e => e.id === i) && a.indexOf(i) === x) });
      delete inc.ro;
      if (old) { s.T.forEach(t => { if (t.project === old.n) t.project = n; }); drop(PJ, 'n', old.n); ch = true; }
      put(PJ, 'n', inc);
    });
    del.forEach(k => { if (!boss) return deny('Only managers can edit projects.');
      if (s.T.some(t => t.project === k)) return deny('This project still has tasks. Delete or move them first.');
      drop(PJ, 'n', k); }); }
  /* leave & permission requests */
  [['L', 'alt'], ['P', null]].forEach(([c, altk]) => {
    const arr = s[c], { up, del } = list(c, 'id');
    up.forEach(inc => {
      const ex = arr.find(x => x.id == inc.id);
      if (!ex) { if (+inc.emp !== u.id) return deny('You can only apply for yourself.'); inc.st = 'Pending'; delete inc.dS; delete inc.aS; return put(arr, 'id', inc); }
      const applicant = ex.emp === u.id, alt = altk && ex[altk] === u.id;
      if (!applicant && !alt && !(approver && ex.emp !== u.id)) return deny("You can't change that request.");
      if (applicant && !isAdmin) { if (inc.st === 'Approved' && ex.st !== 'Approved' || inc.dS !== ex.dS || inc.aS !== ex.aS) return deny("You can't approve your own request."); }
      else if (alt && !approver) { if (inc.dS !== ex.dS) return deny('Only an approver can approve this.'); }
      inc.emp = ex.emp; put(arr, 'id', inc);
    });
    del.forEach(k => { const ex = arr.find(x => String(x.id) === String(k)); if (ex && (ex.emp === u.id || approver)) drop(arr, 'id', k); });
  });
  /* attendance */
  (P.A && Array.isArray(P.A.up) ? P.A.up : []).forEach(x => {
    const d = String(x && x.d), e = +(x && x.e);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d) || !s.E.some(q => q.id === e) || !x.r || typeof x.r !== 'object') return;
    if (!(e === u.id || approver || u.role === 'HR' || mine.includes(e))) return deny("You can't change this attendance record.");
    const day = s.A[d] = s.A[d] || {}; if (!eq(day[e], x.r)) { day[e] = x.r; ch = true; }
  });
  /* notifications (each person may only touch their own) */
  { const { up, del } = list('N', 'id');
    up.forEach(inc => { const ex = s.N.find(n => n.id === inc.id), to = +inc.to; if (!s.E.some(e => e.id === to)) return;
      if (ex) { if (ex.to === u.id) put(s.N, 'id', inc); } else { inc.to = to; s.N.unshift(inc); ch = true; } });
    del.forEach(k => { const ex = s.N.find(n => n.id === k); if (ex && ex.to === u.id) drop(s.N, 'id', k); });
    if (s.N.length > 4000) s.N.length = 4000; }
  /* chats: members only; messages from different people are merged, never lost */
  { const { up, del } = list('C', 'id');
    up.forEach(inc => {
      const ex = s.C.find(c => c.id === inc.id), mem = Array.isArray(inc.m) ? inc.m.map(Number).filter(i => s.E.some(e => e.id === i)) : [];
      if (!ex) { if (!mem.includes(u.id)) return deny('You are not in that chat.'); inc.m = mem; inc.msgs = (inc.msgs || []).slice(-500); return put(s.C, 'id', inc); }
      if (!(ex.m || []).includes(u.id)) return deny('You are not in that chat.');
      const byId = new Map(); (ex.msgs || []).concat(inc.msgs || []).forEach(m => byId.set(m.id, byId.has(m.id) ? Object.assign(byId.get(m.id), m) : m));
      const merged = [...byId.values()].sort((a, b) => a.at - b.at).slice(-500), rd = Object.assign({}, ex.rd);
      Object.keys(inc.rd || {}).forEach(k => { rd[k] = Math.max(rd[k] || 0, inc.rd[k] || 0); });
      const n = Object.assign({}, inc, { msgs: merged, rd, m: mem.length ? mem : ex.m, lat: Math.max(ex.lat || 0, inc.lat || 0) }); put(s.C, 'id', n);
    });
    del.forEach(k => { const ex = s.C.find(c => c.id === k); if (ex && (ex.m || []).includes(u.id)) drop(s.C, 'id', k); }); }
  /* holidays: everyone reads, only HR adds / updates / removes */
  { const { up, del } = list('H', 'id'), may = u.role === 'HR', H = s.H = s.H || [];
    up.forEach(raw => { if (!may) return deny('Only HR can add or update holidays.');
      const inc = { id: +raw.id, d: String(raw.d || ''), n: String(raw.n || '').trim().slice(0, 80), t: String(raw.t || 'Festival').slice(0, 20), r: raw.r ? 1 : 0 };
      if (!inc.id || !/^\d{4}-\d{2}-\d{2}$/.test(inc.d) || !inc.n) return deny('A holiday needs a valid date and a name.');
      put(H, 'id', inc); });
    del.forEach(k => { if (!may) return deny('Only HR can add or update holidays.'); drop(H, 'id', k); }); }
  /* compensatory-off credits: employee claims -> Admin/HR/manager approves (never your own); approvers may also grant directly */
  { const { up, del } = list('CO', 'id'), CO = s.CO = s.CO || [], priv = e => e !== u.id && (isAdmin || u.role === 'HR' || mine.includes(e));
    up.forEach(raw => {
      const ex = CO.find(c => c.id == raw.id), eid = ex ? ex.emp : +raw.emp;
      if (!s.E.some(e => e.id === eid)) return;
      if (!ex) {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(String(raw.d))) return deny('Choose the date you worked.');
        if (eid !== u.id && !priv(eid)) return deny("You can't add comp-off for that person.");
        const own = eid === u.id;
        return put(CO, 'id', { id: raw.id, emp: eid, d: String(raw.d), days: Math.min(3, Math.max(1, Math.round(+raw.days || 1))), why: String(raw.why || '').slice(0, 200), st: own ? 'Pending' : 'Approved', by: own ? 0 : u.id, at: today(), note: '' });
      }
      if (!priv(eid)) return deny("You can't approve this comp-off.");
      if (!['Approved', 'Rejected'].includes(raw.st)) return;
      put(CO, 'id', Object.assign({}, ex, { st: raw.st, by: u.id, at: today(), note: String(raw.note || '').slice(0, 200) }));
    });
    del.forEach(k => { const ex = CO.find(c => String(c.id) === String(k)); if (!ex) return;
      if ((ex.emp === u.id && ex.st === 'Pending') || priv(ex.emp)) drop(CO, 'id', k); else deny("You can't remove that comp-off."); }); }
  /* meetings: anyone can schedule one and invite people. The organiser (or Admin) edits / cancels / deletes it.
     An invitee can only record that they joined; the join time is stamped here by the server, never trusted from the browser. */
  { const { up, del } = list('M', 'id'), M = s.M = s.M || [];
    const okD = x => /^\d{4}-\d{2}-\d{2}$/.test(String(x)), okT = x => /^([01]\d|2[0-3]):[0-5]\d$/.test(String(x));
    const lnk = x => { x = String(x || '').trim().slice(0, 400); return /^https?:\/\/[^\s<>"']+$/i.test(x) ? x : ''; };
    const dur = x => Math.min(480, Math.max(5, Math.round(+x || 30)));
    const invs = (a, org) => [...new Set((Array.isArray(a) ? a : []).map(Number))].filter(i => i !== org && s.E.some(e => e.id === i && e.status === 'Active'));
    const pushM = (to, tx) => { if (!to || +to === u.id) return; s.N.unshift({ id: crypto.randomBytes(6).toString('hex'), to: +to, tx, at: Date.now(), rd: 0, p: 'meet', s: '', ty: 'meet', k: '' }); ch = true; };
    const when = m => m.d + ' ' + m.tm;
    up.forEach(raw => {
      const ex = M.find(m => String(m.id) === String(raw.id));
      if (!ex) {
        const t = String(raw.t || '').trim().slice(0, 120);
        if (!t) return deny('Enter a meeting title.');
        if (!okD(raw.d) || !okT(raw.tm)) return deny('Choose a valid date and start time for the meeting.');
        const inv = invs(raw.inv, u.id); if (!inv.length) return deny('Invite at least one person.');
        const m = { id: String(raw.id).slice(0, 40), t, d: String(raw.d), tm: String(raw.tm), dur: dur(raw.dur), by: u.id, inv, link: lnk(raw.link), note: String(raw.note || '').slice(0, 500), st: 'Scheduled', j: {}, at: Date.now() };
        put(M, 'id', m); inv.forEach(i => pushM(i, u.name + ' invited you to “' + t + '” on ' + when(m))); return;
      }
      const organiser = ex.by === u.id || isAdmin, guest = (ex.inv || []).includes(u.id);
      if (!organiser && !guest) return deny("You can't change that meeting.");
      const nx = Object.assign({}, ex, { j: Object.assign({}, ex.j) });
      /* joining: allowed for the organiser and every invitee, for themselves only */
      if ((ex.by === u.id || guest) && raw.j && typeof raw.j === 'object' && raw.j[u.id] && !nx.j[u.id]) nx.j[u.id] = Date.now();
      if (organiser) {
        const t = String(raw.t == null ? ex.t : raw.t).trim().slice(0, 120); if (!t) return deny('Enter a meeting title.');
        const d = raw.d == null ? ex.d : raw.d, tm = raw.tm == null ? ex.tm : raw.tm; if (!okD(d) || !okT(tm)) return deny('Choose a valid date and start time for the meeting.');
        const inv = raw.inv == null ? ex.inv : invs(raw.inv, ex.by); if (!inv.length) return deny('Invite at least one person.');
        const st = raw.st === 'Cancelled' ? 'Cancelled' : 'Scheduled';
        Object.assign(nx, { t, d: String(d), tm: String(tm), dur: raw.dur == null ? ex.dur : dur(raw.dur), inv, link: raw.link == null ? ex.link : lnk(raw.link), note: raw.note == null ? ex.note : String(raw.note).slice(0, 500), st });
        const moved = nx.d !== ex.d || nx.tm !== ex.tm; if (moved) nx.j = {};
        if (!eq(ex, nx)) {
          const people = [...new Set(ex.inv.concat(inv))].filter(i => i !== ex.by);
          if (st === 'Cancelled' && ex.st !== 'Cancelled') people.forEach(i => pushM(i, u.name + ' cancelled the meeting “' + ex.t + '” (' + when(ex) + ')'));
          else if (st !== 'Cancelled' && (moved || t !== ex.t)) inv.forEach(i => pushM(i, u.name + ' updated the meeting “' + t + '”: now ' + when(nx)));
          inv.filter(i => !ex.inv.includes(i)).forEach(i => st !== 'Cancelled' && !moved && t === ex.t && pushM(i, u.name + ' invited you to “' + t + '” on ' + when(nx)));
        }
      }
      put(M, 'id', nx);
    });
    del.forEach(k => { const ex = M.find(m => String(m.id) === String(k)); if (!ex) return;
      if (ex.by === u.id || isAdmin) drop(M, 'id', k); else deny("You can't delete that meeting."); });
    if (M.length > 3000) { M.sort((a, b) => (b.d + b.tm).localeCompare(a.d + a.tm)); M.length = 3000; } }
  /* calls: anyone can ring anyone. The caller can cancel / end; the person called can only accept, decline, or (1-to-1) end.
     Ring and answer times are stamped here by the server, never trusted from the browser. */
  { const { up } = list('K', 'id'), K = s.K = s.K || [];
    const lnk = x => { x = String(x || '').trim().slice(0, 400); return /^https?:\/\/[^\s<>"']+$/i.test(x) ? x : ''; };
    up.forEach(raw => {
      const ex = K.find(k => String(k.id) === String(raw.id));
      if (!ex) {
        const to = [...new Set((Array.isArray(raw.to) ? raw.to : []).map(Number))].filter(i => i !== u.id && s.E.some(e => e.id === i && e.status === 'Active'));
        if (!to.length) return deny('Choose someone to call.');
        if (K.some(k => k.by === u.id && k.st === 'Ringing')) return deny('You are already calling someone.');
        return put(K, 'id', { id: String(raw.id).slice(0, 40), by: u.id, to, vid: raw.vid ? 1 : 0, link: lnk(raw.link) || MEET_URL + 'InGage-Call-' + crypto.randomBytes(8).toString('hex'), ch: String(raw.ch || '').slice(0, 60), at: Date.now(), st: 'Ringing', r: {}, ac: 0, end: 0 });
      }
      const caller = ex.by === u.id, callee = (ex.to || []).includes(u.id);
      if (!caller && !callee) return deny("You can't change that call.");
      const nx = Object.assign({}, ex, { r: Object.assign({}, ex.r) }), n = Date.now(), ans = raw.r && raw.r[u.id] && raw.r[u.id].s;
      if (callee && !nx.r[u.id] && (ans === 'acc' || ans === 'dec') && (ex.st === 'Ringing' || ex.st === 'Active')) {
        nx.r[u.id] = { s: ans, at: n };
        if (ans === 'acc' && ex.st === 'Ringing') { nx.st = 'Active'; nx.ac = n; }
        else if (ex.st === 'Ringing' && ex.to.every(i => nx.r[i] && nx.r[i].s === 'dec')) { nx.st = 'Declined'; nx.end = n; }
      }
      if (raw.st === 'Ended') {
        if (ex.st === 'Ringing' && caller) missCall(nx, n);
        else if (ex.st === 'Active' && (caller || (callee && ex.to.length === 1))) { nx.st = 'Ended'; nx.end = n; }
      }
      put(K, 'id', nx);
    }); }
  /* leave policy */
  if (P.pol) { if (!isAdmin) deny('Only an admin can change the leave policy.'); else if (P.pol && Array.isArray(P.pol.types) && !eq(s.pol, P.pol)) { s.pol = clone(P.pol); ch = true; } }
  if (ch) { DB.v++; save(); }
  return msgs;
}

/* ---------- http ---------- */
const SEC = { 'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'same-origin' };
const CSP = "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com data:; img-src 'self' data: blob:; media-src 'self' blob: data:; frame-src 'self' blob:; connect-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'";
function send(res, code, obj, extra) { const b = JSON.stringify(obj); res.writeHead(code, Object.assign({ 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }, SEC, extra)); res.end(b); }
function body(req) {
  if (process.env.VERCEL) { let b; try { b = req.body; } catch (e) { return Promise.reject({ code: 400, msg: 'Bad request.' }); }
    if (b !== undefined) { try { return Promise.resolve(Buffer.isBuffer(b) ? JSON.parse(b.toString() || '{}') : typeof b === 'string' ? JSON.parse(b || '{}') : (b || {})); } catch (e) { return Promise.reject({ code: 400, msg: 'Bad request.' }); } } }
  return new Promise((ok, no) => { let n = 0; const c = []; req.on('data', d => { n += d.length; if (n > MAX_BODY) { no({ code: 413, msg: 'That is too large to save. Try smaller files.' }); req.destroy(); } else c.push(d); });
  req.on('end', () => { try { ok(JSON.parse(Buffer.concat(c).toString() || '{}')); } catch (e) { no({ code: 400, msg: 'Bad request.' }); } }); req.on('error', () => no({ code: 400, msg: 'Bad request.' })); }); }
const cookie = (v, remember) => 'sid=' + v + '; HttpOnly; SameSite=Lax; Path=/' + (SECURE ? '; Secure' : '') + (v ? (remember ? '; Max-Age=' + 30 * 86400 : '') : '; Max-Age=0');

async function handle(req, res) {
  try {
    const url = new URL(req.url, 'http://x'), p = url.pathname;
    if (req.method === 'GET' && (p === '/' || p === '/index.html')) {
      return fs.readFile(HTML, (e, b) => { if (e) { res.writeHead(500); return res.end('index.html not found next to server.js'); }
        res.writeHead(200, Object.assign({ 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache', 'Content-Security-Policy': CSP }, SEC)); res.end(b); }); }
    if (p === '/favicon.ico') { res.writeHead(204); return res.end(); }
    const sm = /^\/sounds\/(notification|meeting|call|ringback)\.(mp3|ogg|wav|m4a)$/.exec(p);
    if (req.method === 'GET' && sm) return fs.readFile(path.join(SOUNDS, sm[1] + '.' + sm[2]), (e, b) => { if (e) { res.writeHead(404, SEC); return res.end('Not found'); } res.writeHead(200, Object.assign({ 'Content-Type': SOUND_TYPES[sm[2]], 'Cache-Control': 'no-cache' }, SEC)); res.end(b); });
    if (!p.startsWith('/api/')) { res.writeHead(404, SEC); return res.end('Not found'); }
    if (p === '/api/health') return send(res, 200, { ok: true });
    if (req.method === 'POST' && req.headers['x-requested-with'] !== 'wt') return send(res, 403, { error: 'Forbidden.' });

    if (p === '/api/login' && req.method === 'POST') {
      const b = await body(req), un = String(b.u || '').trim().toLowerCase(), pw = String(b.p || ''), key = (req.socket.remoteAddress || '') + '|' + un;
      if (limited(key)) return send(res, 429, { error: 'Too many attempts. Please wait a few minutes and try again.' });
      const e = S().E.find(x => String(x.u).toLowerCase() === un), a = e && DB.auth[e.id];
      const ok = a ? same(mkHash(pw, a.salt), a.hash) : (mkHash(pw, 'x'), false);
      if (!e || !ok) { fail(key); return send(res, 401, { error: 'Wrong username or password.' }); }
      if (e.status !== 'Active') return send(res, 403, { error: 'This account is inactive. Please contact your admin.' });
      tries.delete(key); const tok = newSession(e.id, !!b.remember);
      return send(res, 200, { id: e.id, name: e.name, role: e.role, def: !!a.def, mb: MEET_URL }, { 'Set-Cookie': cookie(tok, !!b.remember) });
    }
    if (p === '/api/logout' && req.method === 'POST') { const m = /sid=([a-f0-9]{64})/.exec(req.headers.cookie || ''); if (m) { delete DB.sessions[sha(m[1])]; save(); } return send(res, 200, { ok: true }, { 'Set-Cookie': cookie('', 0) }); }
    const u = userOf(req);
    if (u) seen[u.id] = Date.now();
    if (p === '/api/me' && req.method === 'GET') return send(res, 200, u ? { id: u.id, name: u.name, role: u.role, def: !!(DB.auth[u.id] || {}).def, mb: MEET_URL } : {});
    if (!u) return send(res, 401, { error: 'Please sign in again.' });
    if (p === '/api/stream' && req.method === 'GET') {
      if (PGM) { res.writeHead(204, SEC); return res.end(); } /* no long-lived connections here: the page falls back to checking every few seconds */
      res.writeHead(200, Object.assign({ 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache, no-transform', 'Connection': 'keep-alive', 'X-Accel-Buffering': 'no' }, SEC));
      res.write('retry: 3000\n\n'); const c = { res, id: u.id }; streams.add(c); pushPres();
      const mine = [...streams].filter(x => x.id === u.id); if (mine.length > 8) { try { mine[0].res.end(); } catch (e) {} streams.delete(mine[0]); }
      req.on('close', () => { streams.delete(c); pushPres(); }); return;
    }
    if (p === '/api/sounds' && req.method === 'GET') return send(res, 200, soundFiles());
    const pm = /^\/api\/photo\/(\d+)$/.exec(p);
    if (pm && req.method === 'GET') { /* profile photo; the ?v= version in the address changes whenever the photo does, so it can be cached */
      const ph = await blobGet('photo', pm[1]); if (!ph || !/^image\/(jpeg|png|webp)$/.test(ph.ty)) return send(res, 404, { error: 'No photo.' });
      const b = ph.b; res.writeHead(200, Object.assign({ 'Content-Type': ph.ty, 'Content-Length': b.length, 'Cache-Control': 'private, max-age=31536000, immutable' }, SEC)); return res.end(b);
    }
    if (p === '/api/photo' && req.method === 'POST') { /* set or remove a profile photo: your own, or (Admin / HR) someone you manage */
      const b = (await body(req)) || {}, id = +b.id || u.id, e = emp(id); if (!e) return send(res, 404, { error: 'Person not found.' });
      if (id !== u.id && u.role !== 'Admin' && !(u.role === 'HR' && HR_ROLES.includes(e.role))) return send(res, 403, { error: "You can't change this person's photo." });
      if (b.data == null || b.data === '') { await blobDel('photo', id); delete e.pv; }
      else {
        const d = String(b.data); if (!/^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/]+=*$/.test(d)) return send(res, 400, { error: 'Please choose a JPG, PNG or WebP picture.' });
        if (d.length > PHOTO_MAX * 4 / 3 + 40) return send(res, 413, { error: 'That photo is too large.' });
        const m = dataUrl(d); await blobPut('photo', id, m[1], Buffer.from(m[2], 'base64')); e.pv = Date.now();
      }
      DB.v++; save(true); return send(res, 200, { ok: true, pv: e.pv || 0, state: view(u), v: DB.v });
    }
    const fm = /^\/api\/file\/([a-f0-9]{40})$/.exec(p);
    if (fm && req.method === 'GET') { /* attached file; the address is a fingerprint of the content, so it never changes and cannot be guessed */
      const f = await blobGet('file', fm[1]); if (!f) return send(res, 404, { error: 'File not found.' });
      const safe = /^(image\/(png|jpeg|gif|webp)|application\/pdf|video\/[\w.+-]+|audio\/[\w.+-]+|text\/plain)$/.test(f.ty);
      res.writeHead(200, Object.assign({}, SEC, { 'X-Frame-Options': 'SAMEORIGIN', 'Content-Type': safe ? f.ty : 'application/octet-stream', 'Content-Length': f.b.length, 'Cache-Control': 'private, max-age=31536000, immutable', 'Content-Disposition': safe ? 'inline' : 'attachment' },
        f.ty === 'application/pdf' ? {} : { 'Content-Security-Policy': "default-src 'none'; img-src 'self'; media-src 'self'; style-src 'unsafe-inline'; sandbox" }));
      return res.end(f.b);
    }
    sweepCalls();
    if (p === '/api/presence' && req.method === 'POST') {
      const b = (await body(req)) || {};
      if (typeof b.s === 'string') { if (!['available', 'busy', 'away', 'offline'].includes(b.s)) return send(res, 400, { error: 'Unknown status.' }); if (b.s === 'available') delete DB.pres[u.id]; else DB.pres[u.id] = b.s; save(); }
      if (typeof b.auto === 'string') { if (b.auto === 'away') autoAway[u.id] = 1; else delete autoAway[u.id]; }
      pushPres(); return send(res, 200, { ok: true, pr: presenceMap(), ps: DB.pres[u.id] || 'available' });
    }
    if (p === '/api/state' && req.method === 'GET') { const v = url.searchParams.get('v'); if (v !== null && +v === DB.v) return send(res, 200, { same: true, t: Date.now(), pr: presenceMap(), ps: DB.pres[u.id] || 'available' }); return send(res, 200, { state: view(u), v: DB.v, t: Date.now(), pr: presenceMap(), ps: DB.pres[u.id] || 'available' }); }
    if (p === '/api/sync' && req.method === 'POST') {
      const b = await body(req); const msgs = b && b.patch && typeof b.patch === 'object' ? applyPatch(u, b.patch) : [];
      await extFiles(); for (const k of gone.splice(0)) await blobDel('photo', k);
      return send(res, 200, { state: view(u), v: DB.v, msgs, t: Date.now(), pr: presenceMap(), ps: DB.pres[u.id] || 'available' });
    }
    send(res, 404, { error: 'Not found.' });
  } catch (e) {
    if (e && e.code) return send(res, e.code, { error: e.msg });
    console.error(e); try { send(res, 500, { error: 'Something went wrong on the server.' }); } catch (_) {}
  }
}
module.exports = PGM ? pgHandler : NODB ? (req, res) => send(res, 503, { error: 'The database is not connected yet. In Vercel, add a Postgres database and set DATABASE_URL (see README).' }) : handle;
module.exports.DDL = DDL; /* used by scripts/import-to-postgres.js */
if (require.main === module) {
const server = http.createServer(PGM ? pgHandler : handle);
const bye = () => { try { if (!PGM) save(true); } catch (e) {} process.exit(0); };
process.on('SIGINT', bye); process.on('SIGTERM', bye);
server.on('error', e => {
  if (e.code === 'EADDRINUSE') console.error('\n  Port ' + PORT + ' is already in use. Stop the other server, or run with another port, e.g.  PORT=3001 node server.js\n');
  else console.error(e);
  process.exit(1);
});
if (!PGM) {
  const TICK = +process.env.TICK_MS || 60000, nextTick = () => TICK === 60000 ? 60000 - (Date.now() % 60000) + 20 : TICK;
  setTimeout(function tk() { bcast('tick', Date.now()); setTimeout(tk, nextTick()); }, nextTick());
  setInterval(() => { bcast('ping', ''); sweepCalls(); }, 15000);
  setInterval(() => pushPres(), 5000);
}
(PGM ? Promise.resolve() : migrate()).then(() => server.listen(PORT, HOST, () => {
  console.log('\n  Work Tracker is running →  http://localhost:' + PORT);
  if (PGM) return console.log('  Data is saved in the Postgres database (DATABASE_URL)\n');
  const first = S().E.length <= 22;
  if (first) console.log('  First login:  admin / admin123   (you will be asked to change it)' + (DEMO ? '\n  Demo users:   manager, program, lead, emp, hr, ceo  (passwords: manager123, program123, lead123, emp123, hr123, ceo123)' : ''));
  console.log('  Data is saved in ' + DB_FILE + '\n');
}));
}

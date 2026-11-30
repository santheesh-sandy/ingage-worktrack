// Shared helpers: run the real index.html script against the real server inside a fake DOM (no browser needed).
const { spawn } = require('child_process'), fs = require('fs'), os = require('os'), path = require('path'), vm = require('vm');
const ROOT = path.join(__dirname, '..');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const html = fs.readFileSync(process.env.INDEX_FILE || path.join(ROOT, 'index.html'), 'utf8'), scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]), MAIN = scripts[scripts.length - 1];
let base = '';
class El {
  constructor(id) { this.id = id; this.innerHTML = ''; this.textContent = ''; this.value = ''; this.checked = false; this.style = {}; this.dataset = {}; this.className = ''; this.attrs = {};
    this.classList = { add: c => { this.className += ' ' + c }, remove() {}, toggle() {}, contains: () => false }; this.children = [] }
  get firstChild() { return this.innerHTML ? {} : null }
  setAttribute(k, v) { this.attrs[k] = v } getAttribute(k) { return this.attrs[k] == null ? null : this.attrs[k] } removeAttribute() {}
  appendChild(c) { this.children.push(c); return c } remove() {} focus() {} setSelectionRange(a) { this.selectionStart = a } getBoundingClientRect() { return { left: 10, top: 600, width: 400 } } click() {} contains() { return false } addEventListener() {} querySelector() { return null } querySelectorAll() { return [] }
}
function makeClient(offset) {
  const els = {}, st = { off: offset || 0, opened: [], pops: [], osc: 0, store: {}, cookie: '' };
  const doc = { hidden: false, activeElement: null, title: '', body: new El('body'), documentElement: new El('html'),
    getElementById: id => els[id] || (els[id] = new El(id)), createElement: () => new El(), addEventListener() {}, querySelector: () => null, querySelectorAll: () => [] };
  class FD extends Date { constructor(...a) { if (a.length === 0) super(Date.now() + st.off); else super(...a) } static now() { return Date.now() + st.off } }
  class AC { constructor() { this.state = st.acState || 'running'; this.currentTime = 0; this.destination = {} } resume() { this.state = 'running' } createBufferSource() { st.buf = (st.buf || 0) + 1; return { connect() {}, start() {} } } decodeAudioData(ab, ok) { ok({ duration: 2.5 }) }
    createOscillator() { st.osc++; return { frequency: { setValueAtTime() {}, exponentialRampToValueAtTime() {} }, connect() {}, start() {}, stop() {} } } createGain() { return { gain: { setValueAtTime() {}, exponentialRampToValueAtTime() {}, linearRampToValueAtTime() {} }, connect() {} } } }
  const ctx = { document: doc, localStorage: { getItem: k => (k in st.store ? st.store[k] : null), setItem: (k, v) => { st.store[k] = String(v) } },
    matchMedia: () => ({ matches: false, addEventListener() {} }), AudioContext: AC, console, Date: FD, JSON, Math, Object, Array, Promise, Error, RegExp, String, Number, parseInt, parseFloat, isNaN, encodeURIComponent, decodeURIComponent,
    setTimeout, clearTimeout, setInterval: () => 0, clearInterval() {}, requestAnimationFrame: f => setTimeout(f, 0), navigator: { userAgent: 'node' }, location: { hash: '' }, history: {},
    open: u => { st.opened.push(u); return {} }, URL, Blob: class {}, FileReader: class {}, addEventListener() {}, EventSource: class { constructor(u) { st.es = this; this.u = u; this.l = {} } addEventListener(e, f) { this.l[e] = f } close() { this.closed = true } },
    fetch: async (u, o) => { o = Object.assign({}, o); o.headers = Object.assign({}, o.headers, st.cookie ? { cookie: st.cookie } : {});
      const r = await fetch(base + u, o); const sc = r.headers.get('set-cookie'); if (sc) st.cookie = sc.split(';')[0]; return r } };
  ctx.innerHeight = 800; ctx.innerWidth = 1200; ctx.window = ctx; ctx.self = ctx; vm.createContext(ctx); vm.runInContext(MAIN, ctx);
  vm.runInContext('picked=function(){return __pick}; var __orig_pop=pop; pop=function(t,b){__pops.push([t,b])}', Object.assign(ctx, { __pick: [], __pops: st.pops }));
  const run = c => vm.runInContext(c, ctx), val = (id, v) => { doc.getElementById(id).value = v };
  return { ctx, st, run, val, el: id => doc.getElementById(id), doc,
    async login(u, p) { val('lu', u); val('lp', p); run('login()'); for (let i = 0; i < 100 && !run('uid'); i++) await sleep(50); await this.settle() },
    async settle() { for (let i = 0; i < 100; i++) { if (!run('inflight') && !run('dirty')) break; await sleep(40) } await sleep(60) },
    async refresh() { run('SV=-1;poll()'); await sleep(250) } };
}

async function startServer(port, env) {
  const data = fs.mkdtempSync(path.join(os.tmpdir(), 'wtc-')); base = 'http://127.0.0.1:' + port;
  const srv = spawn('node', [path.join(ROOT, 'server.js')], { env: Object.assign({}, process.env, { PORT: port, DATA_DIR: data }, env || {}), stdio: 'pipe' });
  for (let i = 0; i < 150; i++) { try { if ((await fetch(base + '/api/health')).ok) break } catch (e) {} await sleep(100) }
  return srv;
}
module.exports = { makeClient, startServer, sleep, ROOT };

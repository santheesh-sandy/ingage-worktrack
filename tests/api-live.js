const fs = require('fs'), os = require('os'), path = require('path');
const { startServer, sleep } = require('./_client');
const PORT = process.argv[2] || 3220, base = 'http://127.0.0.1:' + PORT, SD = fs.mkdtempSync(path.join(os.tmpdir(), 'wts-'));
let pass = 0, bad = 0; const ok = (c, m) => { c ? pass++ : bad++; console.log(c ? '  PASS' : '  FAIL', m) };
async function login(u, p) {
  const r = await fetch(base + '/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'wt' }, body: JSON.stringify({ u, p }) });
  const ck = (r.headers.get('set-cookie') || '').split(';')[0], j = await r.json();
  return { id: j.id, ck, call: async patch => (await fetch(base + '/api/sync', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'wt', cookie: ck }, body: JSON.stringify({ patch: patch || {} }) })).json() };
}
async function listen(ck, ms) { const ac = new AbortController(), r = await fetch(base + '/api/stream', { headers: { cookie: ck }, signal: ac.signal }); let txt = ''; const rd = r.body.getReader(), dec = new TextDecoder(), t = setTimeout(() => ac.abort(), ms);
  try { for (;;) { const { value, done } = await rd.read(); if (done) break; txt += dec.decode(value) } } catch (e) {} clearTimeout(t); return { status: r.status, type: r.headers.get('content-type'), txt } }
(async () => {
  fs.writeFileSync(path.join(SD, 'call.wav'), Buffer.from('RIFFxxxxWAVEfmt '));
  const srv = await startServer(PORT, { SOUNDS_DIR: SD, TICK_MS: '600' });
  try {
    const a = await login('abinesh', 'emp123'), b = await login('babu', 'manager123');
    console.log('Live connection');
    const pr = listen(a.ck, 2200); await sleep(500); await b.call({ M: { up: [{ id: 'mx', t: 'Live test', d: '2030-01-01', tm: '10:00', inv: [a.id] }], del: [] } });
    const s = await pr; ok(s.status === 200 && /text\/event-stream/.test(s.type), 'stream opens as an event stream');
    ok(/event: v\ndata: \d+/.test(s.txt), 'browser is told the moment something changes');
    ok((s.txt.match(/event: tick/g) || []).length >= 2, 'browser gets a tick (used to start meetings and calls on time)');
    const anon = await fetch(base + '/api/stream'); ok(anon.status === 401, 'stream needs a signed-in user'); await anon.body.cancel();
    console.log('Custom sounds');
    let r = await (await fetch(base + '/api/sounds', { headers: { cookie: a.ck } })).json(); ok(r.k === '/sounds/call.wav' && !r.m && !r.n, 'lists only the sound files that exist');
    r = await fetch(base + '/sounds/call.wav'); ok(r.status === 200 && r.headers.get('content-type') === 'audio/wav' && (await r.arrayBuffer()).byteLength === 16, 'serves the file as audio');
    for (const u of ['/sounds/../server.js', '/sounds/call.exe', '/sounds/%2e%2e/server.js', '/sounds/other.mp3', '/sounds/meeting.mp3']) { r = await fetch(base + u); ok(r.status === 404, 'blocks ' + u) }
  } catch (e) { bad++; console.log('ERROR', e) }
  srv.kill(); console.log('\n' + pass + ' passed, ' + bad + ' failed'); process.exit(bad ? 1 : 0);
})();

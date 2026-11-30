const { spawn } = require('child_process'), fs = require('fs'), os = require('os'), path = require('path');
const PORT = process.argv[2] || 3217, DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'wt7-')), base = 'http://127.0.0.1:' + PORT;
let pass = 0, bad = 0; const ok = (c, m) => { c ? pass++ : bad++; console.log(c ? '  PASS' : '  FAIL', m) };
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function login(u, p) {
  const r = await fetch(base + '/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'wt' }, body: JSON.stringify({ u, p }) });
  const ck = (r.headers.get('set-cookie') || '').split(';')[0], j = await r.json();
  return { id: j.id, mb: j.mb, call: async patch => (await fetch(base + '/api/sync', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'wt', cookie: ck }, body: JSON.stringify({ patch: patch || {} }) })).json() };
}
(async () => {
  const srv = spawn('node', [path.join(__dirname, '..', 'server.js')], { env: Object.assign({}, process.env, { PORT, DATA_DIR: DATA, CALL_RING_MS: '1500' }), stdio: 'pipe' });
  for (let i = 0; i < 150; i++) { try { if ((await fetch(base + '/api/health')).ok) break } catch (e) {} await sleep(100); }
  try {
    const mgr = await login('babu', 'manager123'), a = await login('abinesh', 'emp123'), b = await login('madhan', 'emp123'), c = await login('pooja', 'emp123');
    ok(/^https?:\/\/.+\/$/.test(mgr.mb), 'server tells the browser which video-room address to use');
    console.log('Calls');
    let r = await mgr.call({ K: { up: [{ id: 'k1', to: [a.id, mgr.id, 99999], vid: 1, link: 'https://meet.example/x', at: 5, st: 'Active', r: { [a.id]: { s: 'acc' } } }], del: [] } });
    let k = r.state.K.find(x => x.id === 'k1');
    ok(k && k.by === mgr.id && k.st === 'Ringing' && k.to.length === 1 && k.to[0] === a.id && k.at > 1000 && !k.r[a.id], 'caller starts a ringing call (server sets caller, status, ring time; ignores forged fields)');
    ok(typeof r.t === 'number' && Math.abs(r.t - Date.now()) < 5000, 'server sends its clock so browsers agree on ring time');
    r = await a.call({}); ok(r.state.K.some(x => x.id === 'k1'), 'person called sees the call');
    r = await c.call({}); ok(!r.state.K.some(x => x.id === 'k1'), 'others cannot see it');
    r = await mgr.call({ K: { up: [{ id: 'k2', to: [b.id] }], del: [] } }); ok(!r.state.K.some(x => x.id === 'k2') && (r.msgs || []).length, 'cannot ring two people at once from one call');
    r = await c.call({ K: { up: [Object.assign({}, k, { st: 'Ended' })], del: [] } }); r = await mgr.call({}); ok(r.state.K.find(x => x.id === 'k1').st === 'Ringing', 'outsider cannot change the call');
    r = await a.call({ K: { up: [Object.assign({}, k, { st: 'Active', ac: 1 })], del: [] } }); ok(r.state.K.find(x => x.id === 'k1').st === 'Ringing', 'callee cannot force the call to start');
    r = await a.call({ K: { up: [Object.assign({}, k, { r: { [a.id]: { s: 'acc' }, [b.id]: { s: 'acc' } } })], del: [] } }); k = r.state.K.find(x => x.id === 'k1');
    ok(k.st === 'Active' && k.ac > 1000 && k.r[a.id].s === 'acc' && !k.r[b.id], 'accepting starts the call (answer time stamped, only for yourself)');
    r = await mgr.call({ K: { up: [Object.assign({}, k, { st: 'Ended' })], del: [] } }); k = r.state.K.find(x => x.id === 'k1'); ok(k.st === 'Ended' && k.end >= k.ac, 'caller ends the call');
    console.log('Decline / cancel / no answer');
    r = await mgr.call({ K: { up: [{ id: 'k3', to: [a.id] }], del: [] } });
    r = await a.call({ K: { up: [Object.assign({}, r.state.K.find(x => x.id === 'k3'), { r: { [a.id]: { s: 'dec' } } })], del: [] } }); ok(r.state.K.find(x => x.id === 'k3').st === 'Declined', 'declining a 1-to-1 call ends it');
    r = await mgr.call({ K: { up: [{ id: 'k4', to: [a.id] }], del: [] } });
    r = await mgr.call({ K: { up: [Object.assign({}, r.state.K.find(x => x.id === 'k4'), { st: 'Ended' })], del: [] } }); ok(r.state.K.find(x => x.id === 'k4').st === 'Missed', 'cancelling before it is answered counts as missed');
    r = await a.call({}); ok(r.state.N.some(n => n.ty === 'call' && /Missed call from Babu/.test(n.tx) && n.p === 'calls'), 'person called gets a missed-call notification');
    r = await mgr.call({ K: { up: [{ id: 'k5', to: [a.id, b.id] }], del: [] } });
    r = await a.call({ K: { up: [Object.assign({}, r.state.K.find(x => x.id === 'k5'), { r: { [a.id]: { s: 'dec' } } })], del: [] } }); ok(r.state.K.find(x => x.id === 'k5').st === 'Ringing', 'group call keeps ringing for the others when one declines');
    await sleep(1800); r = await b.call({}); k = r.state.K.find(x => x.id === 'k5');
    ok(k.st === 'Missed' && r.state.N.some(n => /Missed call from Babu/.test(n.tx) && n.k === 'mc:k5'), 'unanswered call becomes missed after the ring time, with an alert');
    r = await a.call({}); ok(!r.state.N.some(n => n.k === 'mc:k5'), 'someone who already declined is not told it was missed');
  } catch (e) { bad++; console.log('ERROR', e) }
  srv.kill(); console.log('\n' + pass + ' passed, ' + bad + ' failed'); process.exit(bad ? 1 : 0);
})();

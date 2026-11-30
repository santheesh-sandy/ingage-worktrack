const { spawn } = require('child_process'), fs = require('fs'), os = require('os'), path = require('path');
const PORT = process.argv[2] || 3216, DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'wt6-')), base = 'http://127.0.0.1:' + PORT;
let pass = 0, bad = 0; const ok = (c, m) => { c ? pass++ : bad++; console.log(c ? '  PASS' : '  FAIL', m) };
async function login(u, p) {
  const r = await fetch(base + '/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'wt' }, body: JSON.stringify({ u, p }) });
  const ck = (r.headers.get('set-cookie') || '').split(';')[0], j = await r.json();
  return { id: j.id, call: async patch => (await fetch(base + '/api/sync', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'wt', cookie: ck }, body: JSON.stringify({ patch: patch || {} }) })).json() };
}
(async () => {
  const srv = spawn('node', [path.join(__dirname, '..', 'server.js')], { env: Object.assign({}, process.env, { PORT, DATA_DIR: DATA }), stdio: 'pipe' });
  for (let i = 0; i < 150; i++) { try { if ((await fetch(base + '/api/health')).ok) break } catch (e) {} await new Promise(r => setTimeout(r, 100)); }
  try {
    const mgr = await login('babu', 'manager123'), a = await login('abinesh', 'emp123'), b = await login('madhan', 'emp123'), c = await login('pooja', 'emp123'), adm = await login('admin', 'admin123');
    console.log('Meetings');
    const M = { id: 'm1', t: 'Sprint review', d: '2030-05-01', tm: '10:30', dur: 45, inv: [a.id, b.id], link: 'https://example.com/room', note: 'Agenda', st: 'Scheduled', j: { [a.id]: 1 } };
    let r = await mgr.call({ M: { up: [M], del: [] } }); let m = r.state.M.find(x => x.id === 'm1');
    ok(m && m.by === mgr.id && m.dur === 45 && m.inv.length === 2, 'manager schedules a meeting (organiser stamped by server)');
    ok(!m.j[a.id], 'cannot pre-fill someone else’s join');
    r = await a.call({}); ok(r.state.M.some(x => x.id === 'm1') && r.state.N.some(n => n.ty === 'meet' && /Sprint review/.test(n.tx)), 'invitee sees it and is notified');
    r = await c.call({}); ok(!r.state.M.some(x => x.id === 'm1'), 'someone not invited cannot see it');
    r = await adm.call({}); ok(!r.state.M.some(x => x.id === 'm1'), 'meetings are private to participants');
    r = await a.call({ M: { up: [Object.assign({}, m, { t: 'Hacked', tm: '23:00', inv: [c.id], j: { [a.id]: 1, [b.id]: 1 } })], del: [] } }); m = r.state.M.find(x => x.id === 'm1');
    ok(m.t === 'Sprint review' && m.tm === '10:30' && m.inv.length === 2, 'invitee cannot edit the meeting');
    ok(m.j[a.id] && !m.j[b.id] && m.j[a.id] > 1000, 'invitee join is recorded with a server timestamp, for themselves only');
    r = await c.call({ M: { up: [Object.assign({}, m, { t: 'Nope' })], del: [] } }); r = await mgr.call({}); ok(r.state.M.find(x => x.id === 'm1').t === 'Sprint review', 'outsider cannot edit');
    r = await mgr.call({ M: { up: [Object.assign({}, m, { tm: '11:00' })], del: [] } }); m = r.state.M.find(x => x.id === 'm1');
    ok(m.tm === '11:00' && Object.keys(m.j).length === 0, 'organiser reschedules and join marks reset');
    r = await b.call({}); ok(r.state.N.some(n => /updated the meeting/.test(n.tx)), 'invitees told about the new time');
    r = await mgr.call({ M: { up: [{ id: 'bad', t: '', d: '2030-01-01', tm: '10:00', inv: [a.id] }, { id: 'bad2', t: 'x', d: 'nope', tm: '10:00', inv: [a.id] }, { id: 'bad3', t: 'x', d: '2030-01-01', tm: '10:00', inv: [] }, { id: 'bad4', t: 'x', d: '2030-01-01', tm: '10:00', inv: [a.id], link: 'javascript:alert(1)' }], del: [] } });
    ok(!r.state.M.some(x => ['bad', 'bad2', 'bad3'].includes(x.id)) && (r.msgs || []).length >= 3, 'rejects empty title, bad date, no invitees');
    ok((r.state.M.find(x => x.id === 'bad4') || {}).link === '', 'non-http links are dropped');
    r = await mgr.call({ M: { up: [Object.assign({}, m, { st: 'Cancelled' })], del: [] } }); r = await a.call({});
    ok(r.state.M.find(x => x.id === 'm1').st === 'Cancelled' && r.state.N.some(n => /cancelled the meeting/.test(n.tx)), 'cancel notifies invitees');
    r = await a.call({ M: { up: [], del: ['m1'] } }); ok(r.state.M.some(x => x.id === 'm1'), 'invitee cannot delete');
    r = await mgr.call({ M: { up: [], del: ['m1'] } }); ok(!r.state.M.some(x => x.id === 'm1'), 'organiser deletes');
  } catch (e) { bad++; console.log('ERROR', e) }
  srv.kill(); console.log('\n' + pass + ' passed, ' + bad + ' failed'); process.exit(bad ? 1 : 0);
})();

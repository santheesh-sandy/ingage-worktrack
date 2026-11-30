const { spawn } = require('child_process'), fs = require('fs'), os = require('os'), path = require('path');
const PORT = process.argv[2] || 3141, DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'wt2-')), base = 'http://127.0.0.1:' + PORT;
let pass = 0, bad = 0; const ok = (c, m) => { c ? pass++ : bad++; console.log(c ? '  PASS' : '  FAIL', m) };
async function login(u, p) {
  const r = await fetch(base + '/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'wt' }, body: JSON.stringify({ u, p }) });
  const ck = (r.headers.get('set-cookie') || '').split(';')[0], j = await r.json();
  return { id: j.id, call: async patch => (await fetch(base + '/api/sync', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'wt', cookie: ck }, body: JSON.stringify({ patch: patch || {} }) })).json() };
}
(async () => {
  const srv = spawn('node', [path.join(process.env.APP_DIR || path.join(__dirname, '..'), 'server.js')], { env: Object.assign({}, process.env, { PORT, DATA_DIR: DATA }), stdio: 'pipe' });
  for (let i = 0; i < 100; i++) { try { if ((await fetch(base + '/api/health')).ok) break } catch (e) {} await new Promise(r => setTimeout(r, 100)); } /* wait until the server answers (first start hashes 17 passwords) */
  try {
    const emp = await login('abinesh', 'emp123'), mgr = await login('babu', 'manager123'), adm = await login('admin', 'admin123'), lead = await login('abishek', 'lead123'), hr = await login('hr', 'hr123'), o = await login('madhan', 'emp123');
    console.log('Leave');
    const L = { id: 'L1', emp: emp.id, type: 'Casual Leave', from: '2030-02-01', to: '2030-02-02', days: 2, why: 'x', st: 'Pending', at: Date.now() };
    let r = await emp.call({ L: { up: [L], del: [] } }); ok(r.state.L.some(x => x.id === 'L1'), 'employee applies for leave');
    r = await emp.call({ L: { up: [Object.assign({}, L, { st: 'Approved', dS: 'Approved' })], del: [] } }); ok(r.state.L[0].st === 'Pending', 'employee cannot approve own leave');
    r = await mgr.call({ L: { up: [Object.assign({}, L, { st: 'Approved', dS: 'Approved' })], del: [] } }); ok(r.state.L.find(x => x.id === 'L1').st === 'Approved', 'manager approves leave');
    r = await o.call({}); ok(!r.state.L.some(x => x.id === 'L1'), 'other employee cannot see the leave');
    console.log('Attendance');
    r = await emp.call({ A: { up: [{ d: '2030-01-01', e: emp.id, r: { s: 'P', in: '09:00' } }] } }); ok(r.state.A['2030-01-01'] && r.state.A['2030-01-01'][emp.id], 'employee marks own attendance');
    r = await emp.call({ A: { up: [{ d: '2030-01-01', e: o.id, r: { s: 'P', in: '09:00' } }] } }); ok(!(r.state.A['2030-01-01'] || {})[o.id], "employee cannot mark someone else's attendance");
    r = await hr.call({ A: { up: [{ d: '2030-01-01', e: o.id, r: { s: 'A' } }] } }); ok(r.state.A['2030-01-01'][o.id], 'HR can correct attendance');
    console.log('Chat');
    const C = { id: 'c1', t: 'dm', m: [emp.id, o.id], msgs: [{ id: 'm1', f: emp.id, tx: 'hi', at: 1 }], rd: {}, lat: 1 };
    r = await emp.call({ C: { up: [C], del: [] } }); ok(r.state.C.some(x => x.id === 'c1'), 'chat created');
    r = await o.call({ C: { up: [Object.assign({}, C, { msgs: [{ id: 'm2', f: o.id, tx: 'yo', at: 2 }] })], del: [] } }); ok(r.state.C.find(x => x.id === 'c1').msgs.length === 2, 'messages from two people merged');
    r = await lead.call({}); ok(!r.state.C.some(x => x.id === 'c1'), 'non-member cannot see chat');
    console.log('People & passwords');
    r = await emp.call({ E: { up: [Object.assign({}, r.state.E.find(e => e.id === emp.id), { role: 'Admin' })], del: [] } }); ok(r.state.E.find(e => e.id === emp.id).role === 'Employee', 'employee cannot promote self');
    r = await adm.call({ E: { up: [{ id: 99, name: 'New Guy', u: 'newguy', role: 'Employee', mgr: 4, dept: 'Development', desig: 'Dev', _pw: 'secret1' }], del: [] } }); ok(r.state.E.some(e => e.u === 'newguy'), 'admin adds employee');
    const n = await login('newguy', 'secret1'); ok(n.id === 99, 'new employee can log in');
    r = await emp.call({ E: { up: [Object.assign({}, r.state.E.find(e => e.id === emp.id), { _pw: 'newpass1', _cur: 'wrong' })], del: [] } }); ok((r.msgs || []).length > 0, 'wrong current password rejected');
    r = await emp.call({ E: { up: [Object.assign({}, r.state.E.find(e => e.id === emp.id), { _pw: 'newpass1', _cur: 'emp123' })], del: [] } }); ok(!(r.msgs || []).length && (await login('abinesh', 'newpass1')).id === emp.id, 'password change works');
    console.log('Projects & tasks');
    r = await mgr.call({ PJ: { up: [{ n: 'Alpha', c: '#fff' }], del: [] } }); ok(r.state.PJ.some(p => p.n === 'Alpha'), 'manager creates project');
    r = await emp.call({ PJ: { up: [{ n: 'Beta' }], del: [] } }); ok(!r.state.PJ.some(p => p.n === 'Beta'), 'employee cannot create project');
    const T = { id: 777, title: 'assigned', project: 'Alpha', emp: emp.id, by: 0, pri: 'High', due: '2030-01-01', st: 'Pending', pr: 0, hrs: 2, fl: [], dl: [], ev: {} };
    r = await lead.call({ T: { up: [T], del: [] } }); ok(r.state.T.find(x => x.id === 777).by === lead.id, 'assigned task stamped with assigner');
    r = await emp.call({ T: { up: [Object.assign({}, T, { by: lead.id, st: 'Accepted' })], del: [] } }); ok(r.state.T.find(x => x.id === 777).st === 'Accepted', 'employee accepts assigned task');
    r = await emp.call({ T: { up: [], del: [777] } }); ok(r.state.T.some(x => x.id === 777), 'employee cannot delete assigned task');
    r = await lead.call({ T: { up: [], del: [777] } }); ok(!r.state.T.some(x => x.id === 777), 'assigner can delete task');
  } catch (e) { bad++; console.log('ERROR', e) }
  srv.kill(); console.log('\n' + pass + ' passed, ' + bad + ' failed'); process.exit(bad ? 1 : 0);
})();

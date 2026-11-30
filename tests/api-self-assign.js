// API-level regression tests for Work Tracker (no deps). Usage: node api.js [port]
const { spawn } = require('child_process'), fs = require('fs'), os = require('os'), path = require('path');
const ROOT = process.env.APP_DIR || path.join(__dirname, '..'), PORT = process.argv[2] || 3111;
const DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'wt-'));
const base = 'http://127.0.0.1:' + PORT;
let pass = 0, failN = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  PASS', m) } else { failN++; console.log('  FAIL', m) } };
async function login(u, p) {
  const r = await fetch(base + '/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'wt' }, body: JSON.stringify({ u, p }) });
  const ck = (r.headers.get('set-cookie') || '').split(';')[0], j = await r.json();
  const call = async (patch) => { const r = await fetch(base + '/api/sync', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'wt', cookie: ck }, body: JSON.stringify({ patch: patch || {} }) }); return r.json() };
  return { id: j.id, call };
}
const mk = (o) => Object.assign({ id: Date.now() + Math.floor(Math.random() * 1e6), title: 't', project: 'Ad-hoc', pri: 'Medium', due: '2030-01-01', pr: 0, hrs: 4, inst: '', fl: [], dl: [], req: 0, note: '', rr: '', rej: '', ev: {} }, o);
(async () => {
  const srv = spawn('node', [path.join(ROOT, 'server.js')], { env: Object.assign({}, process.env, { PORT, DATA_DIR: DATA }), stdio: 'pipe' });
  for (let i = 0; i < 100; i++) { try { if ((await fetch(base + '/api/health')).ok) break } catch (e) {} await new Promise(r => setTimeout(r, 100)); } /* wait until the server answers (first start hashes 17 passwords) */
  try {
    const emp = await login('abinesh', 'emp123'), lead = await login('abishek', 'lead123'), pm = await login('jeyaram', 'lead123'), adm = await login('admin', 'admin123'), other = await login('madhan', 'emp123'), hr = await login('hr', 'hr123');
    console.log('Self-assign flow');
    let t = mk({ title: 'self task', emp: emp.id, by: lead.id, ap: lead.id, self: 1, st: 'Approval' });
    let r = await emp.call({ T: { up: [t], del: [] } });
    ok(r.state.T.some(x => x.id === t.id), 'employee self-assigned task is saved');
    ok(!(r.msgs || []).length, 'no denial message');
    let saved = r.state.T.find(x => x.id === t.id) || {};
    ok(saved.by === lead.id && saved.ap === lead.id, 'approver kept (by/ap = team lead)');
    ok(saved.emp === emp.id && saved.st === 'Approval', 'owner is employee, status Approval');
    r = await lead.call({}); ok(r.state.T.some(x => x.id === t.id), 'approver can see the request');
    r = await emp.call({ T: { up: [Object.assign({}, saved, { st: 'Accepted' })], del: [] } });
    ok(r.state.T.find(x => x.id === t.id).st === 'Approval', 'employee cannot approve own request');
    ok((r.msgs || []).length > 0, 'denial message returned');
    r = await lead.call({ T: { up: [Object.assign({}, saved, { st: 'Accepted', by: lead.id })], del: [] } });
    ok(r.state.T.find(x => x.id === t.id).st === 'Accepted', 'approver approves');
    r = await emp.call({}); ok(r.state.T.find(x => x.id === t.id).st === 'Accepted', 'employee sees approved task');
    const a2 = Object.assign({}, r.state.T.find(x => x.id === t.id), { st: 'In Progress', pr: 40 });
    r = await emp.call({ T: { up: [a2], del: [] } });
    ok(r.state.T.find(x => x.id === t.id).st === 'In Progress', 'employee can progress approved task');
    console.log('Withdraw / reject / resubmit');
    let w = mk({ title: 'withdraw me', emp: emp.id, by: lead.id, ap: lead.id, self: 1, st: 'Approval' });
    await emp.call({ T: { up: [w], del: [] } });
    r = await emp.call({ T: { up: [], del: [w.id] } });
    ok(!r.state.T.some(x => x.id === w.id), 'employee can withdraw own pending request');
    let rj = mk({ title: 'reject me', emp: emp.id, by: lead.id, ap: lead.id, self: 1, st: 'Approval' });
    await emp.call({ T: { up: [rj], del: [] } });
    r = await lead.call({ T: { up: [Object.assign({}, rj, { st: 'Rejected', rej: 'no' })], del: [] } });
    ok(r.state.T.find(x => x.id === rj.id).st === 'Rejected', 'approver rejects');
    r = await emp.call({ T: { up: [Object.assign({}, rj, { st: 'Approval', rej: '', ap: lead.id, by: lead.id })], del: [] } });
    ok(r.state.T.find(x => x.id === rj.id).st === 'Approval', 'employee resubmits after rejection');
    console.log('Security');
    let f = mk({ title: 'fake assign', emp: other.id, by: lead.id, st: 'Pending' });
    r = await emp.call({ T: { up: [f], del: [] } });
    ok(!r.state.T.some(x => x.id === f.id), 'employee cannot assign work to someone else');
    let nb = mk({ title: 'no approver', emp: emp.id, by: emp.id, ap: emp.id, self: 1, st: 'Approval' });
    r = await emp.call({ T: { up: [nb], del: [] } });
    ok(!r.state.T.some(x => x.id === nb.id), 'cannot name yourself as approver');
    let ba = mk({ title: 'bad approver', emp: emp.id, by: other.id, ap: other.id, self: 1, st: 'Approval' });
    r = await emp.call({ T: { up: [ba], del: [] } });
    ok(!r.state.T.some(x => x.id === ba.id), 'approver must be a manager-type role');
    let direct = mk({ title: 'skip approval', emp: emp.id, by: lead.id, ap: lead.id, self: 1, st: 'Accepted' });
    r = await emp.call({ T: { up: [direct], del: [] } });
    const sd = r.state.T.find(x => x.id === direct.id);
    ok(!sd || sd.st === 'Approval', 'new self task cannot skip approval');
    console.log('Manager flows (regression)');
    let m1 = mk({ title: 'lead assigns', emp: emp.id, by: lead.id, st: 'Pending', project: 'P' });
    r = await lead.call({ T: { up: [m1], del: [] } });
    ok(r.state.T.some(x => x.id === m1.id), 'team lead can assign to a team member');
    let m2 = mk({ title: 'pm self', emp: pm.id, by: adm.id, ap: adm.id, self: 1, st: 'Approval' });
    r = await pm.call({ T: { up: [m2], del: [] } });
    ok(r.state.T.some(x => x.id === m2.id), 'manager-type user can self-assign to a higher approver');
    r = await adm.call({ T: { up: [Object.assign({}, m2, { st: 'Accepted', by: adm.id })], del: [] } });
    ok(r.state.T.find(x => x.id === m2.id).st === 'Accepted', 'admin approves PM self-assigned task');
    r = await hr.call({ T: { up: [mk({ title: 'hr self', emp: hr.id, by: adm.id, ap: adm.id, self: 1, st: 'Approval' })], del: [] } });
    ok(true, 'HR sync does not crash');
  } catch (e) { failN++; console.log('ERROR', e) }
  srv.kill(); console.log('\n' + pass + ' passed, ' + failN + ' failed'); process.exit(failN ? 1 : 0);
})();

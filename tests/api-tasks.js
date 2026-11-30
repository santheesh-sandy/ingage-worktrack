// API tests for: team-wise assigning, edit with deadline, reassign notifications, On Hold, projects. Usage: node api-tasks.js [port]
const { spawn } = require('child_process'), fs = require('fs'), os = require('os'), path = require('path');
const ROOT = process.env.APP_DIR || path.join(__dirname, '..'), PORT = process.argv[2] || 3213;
const DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'wt3-')), base = 'http://127.0.0.1:' + PORT;
let pass = 0, bad = 0; const ok = (c, m) => { c ? pass++ : bad++; console.log(c ? '  PASS' : '  FAIL', m) };
async function login(u, p) {
  const r = await fetch(base + '/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'wt' }, body: JSON.stringify({ u, p }) });
  const ck = (r.headers.get('set-cookie') || '').split(';')[0], j = await r.json();
  return { id: j.id, call: async patch => (await fetch(base + '/api/sync', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'wt', cookie: ck }, body: JSON.stringify({ patch: patch || {} }) })).json() };
}
let seq = 9000;
const mk = o => Object.assign({ id: ++seq, title: 't' + seq, project: 'Alpha', pri: 'Medium', due: '2030-01-01', st: 'Pending', pr: 0, hrs: 4, inst: '', fl: [], dl: [], req: 0, note: '', rr: '', rej: '', ev: { as: '2030-01-01 09:00' } }, o);
const T = (r, id) => (r.state.T || []).find(x => x.id === id);
(async () => {
  const srv = spawn('node', [path.join(ROOT, 'server.js')], { env: Object.assign({}, process.env, { PORT, DATA_DIR: DATA }), stdio: 'pipe' });
  for (let i = 0; i < 100; i++) { try { if ((await fetch(base + '/api/health')).ok) break } catch (e) {} await new Promise(r => setTimeout(r, 100)); }
  try {
    const adm = await login('admin', 'admin123'), mgr = await login('babu', 'manager123'), pm = await login('jeyaram', 'lead123'), lead = await login('abishek', 'lead123');
    const names = ['abinesh', 'madhan', 'silambarasan', 'deepika', 'dhivya', 'divya', 'gunaseelan', 'pooja', 'rajashree', 'santheesh', 'pavithra'];
    const E = {}; for (const n of names) E[n] = await login(n, 'emp123');
    const emp = E.abinesh, other = E.madhan;
    const mine = async who => (await who.call({})).state;

    console.log('Team-wise assigning (one copy per person)');
    const ids = names.map(n => E[n].id), copies = ids.map(id => mk({ title: 'Dev sprint', emp: id }));
    let r = await lead.call({ T: { up: copies, del: [] } });
    ok(copies.every(c => T(r, c.id)), 'team lead assigns one task to all 11 team members');
    ok(new Set(copies.map(c => c.id)).size === 11 && copies.every(c => T(r, c.id).by === lead.id), 'each copy has its own id and is stamped with the assigner');
    const part = [E.madhan.id, E.pooja.id].map(id => mk({ title: 'Two people', emp: id }));
    r = await lead.call({ T: { up: part, del: [] } }); ok(part.every(c => T(r, c.id)), 'assigning to just 2 members works');
    r = await lead.call({ T: { up: [mk({ emp: pm.id })], del: [] } }); ok((r.msgs || []).length > 0, "team lead cannot assign to someone outside their team (their own manager)");
    r = await emp.call({ T: { up: [mk({ emp: other.id })], del: [] } }); ok((r.msgs || []).length > 0, 'employee cannot assign tasks');
    r = await mgr.call({ T: { up: [mk({ emp: lead.id })], del: [] } }); ok(!(r.msgs || []).length, 'manager can assign to a team lead below them');
    r = await adm.call({ T: { up: [mk({ emp: mgr.id })], del: [] } }); ok(!(r.msgs || []).length, 'admin can assign to anyone');
    r = await lead.call({ T: { up: [mk({ emp: emp.id, st: 'Completed', pr: 100 })], del: [] } }); ok(r.state.T.filter(x => x.title.startsWith('t') && x.st === 'Completed').length === 0, 'a new task always starts as Assigned (cannot be created pre-completed)');

    console.log('Edit task + deadline');
    const t = mk({ title: 'Edit me', emp: emp.id, due: '2030-03-01' });
    await lead.call({ T: { up: [t], del: [] } });
    r = await lead.call({ T: { up: [Object.assign({}, t, { by: lead.id, due: '2030-03-20', pri: 'High', title: 'Edit me v2' })], del: [] } });
    ok(T(r, t.id).due === '2030-03-20' && T(r, t.id).pri === 'High' && T(r, t.id).title === 'Edit me v2', 'assigner edits title, priority and deadline');
    r = await emp.call({}); let n = r.state.N.filter(x => /updated your task/.test(x.tx));
    ok(n.length === 1 && /deadline 2030-03-01 → 2030-03-20/.test(n[0].tx), 'assignee is notified of the new deadline');
    r = await emp.call({ T: { up: [Object.assign({}, T(r, t.id), { due: '2031-01-01', title: 'hacked', pri: 'Low', hrs: 99 })], del: [] } });
    ok(T(r, t.id).due === '2030-03-20' && T(r, t.id).title === 'Edit me v2' && T(r, t.id).hrs === 4, 'the person doing the task cannot change its deadline, title or hours');
    r = await other.call({ T: { up: [Object.assign({}, T(r, t.id), { due: '2040-01-01' })], del: [] } }); ok(T(r, t.id).due === '2030-03-20', 'an unrelated employee cannot edit it');

    console.log('Reassign + notifications');
    const ra = mk({ title: 'Move me', emp: emp.id });
    await lead.call({ T: { up: [ra], del: [] } });
    let cur = T(await emp.call({}), ra.id);
    r = await emp.call({ T: { up: [Object.assign({}, cur, { st: 'In Progress', pr: 40 })], del: [] } });
    r = await lead.call({ T: { up: [Object.assign({}, T(r, ra.id), { emp: other.id, st: 'Pending', pr: 0, by: lead.id, rs: 'Workload balancing', ev: { as: 'x' } })], del: [] } });
    ok(T(r, ra.id).emp === other.id && T(r, ra.id).st === 'Pending' && T(r, ra.id).pf === emp.id, 'task moves to the new person, back to Assigned, remembers who had it');
    r = await emp.call({}); n = r.state.N.filter(x => /reassigned your task/.test(x.tx) && /Move me/.test(x.tx));
    ok(n.length === 1 && /Madhan/.test(n[0].tx) && /Workload balancing/.test(n[0].tx), 'previous employee is told "your task was reassigned to Madhan" (with the reason)');
    r = await other.call({}); ok(r.state.N.some(x => /reassigned a task to you: Move me/.test(x.tx)), 'new employee is notified too');
    ok(!r.state.N.some(x => /reassigned your task/.test(x.tx) && /Move me/.test(x.tx)), 'new employee does not get the "taken away" message');
    r = await lead.call({}); ok(!r.state.N.some(x => /Move me/.test(x.tx)), 'the person who reassigned is not notified about their own action');
    r = await lead.call({ T: { up: [Object.assign({}, T(r, ra.id), { emp: pm.id })], del: [] } }); ok((r.msgs || []).length > 0 && T(r, ra.id).emp === other.id, 'cannot reassign to someone outside your team');
    const sf = mk({ title: 'Self thing', emp: emp.id, by: lead.id, ap: lead.id, self: 1, st: 'Approval' });
    await emp.call({ T: { up: [sf], del: [] } }); r = await lead.call({ T: { up: [Object.assign({}, sf, { st: 'Accepted', by: lead.id })], del: [] } });
    r = await lead.call({ T: { up: [Object.assign({}, T(r, sf.id), { emp: other.id, st: 'Pending', by: lead.id })], del: [] } });
    ok(T(r, sf.id).emp === other.id && !T(r, sf.id).self && !T(r, sf.id).ap, 'reassigning a self-assigned task clears the self-assigned flag');
    r = await other.call({ T: { up: [Object.assign({}, T(r, sf.id), { st: 'Accepted' })], del: [] } }); ok(T(r, sf.id).st === 'Accepted' && !(r.msgs || []).length, 'the new person can accept it normally');

    console.log('On Hold');
    const h = mk({ title: 'Hold me', emp: emp.id });
    await lead.call({ T: { up: [h], del: [] } }); cur = T(await emp.call({}), h.id);
    r = await emp.call({ T: { up: [Object.assign({}, cur, { st: 'On Hold', hw: 'x' })], del: [] } }); ok(T(r, h.id).st === 'Pending' && (r.msgs || []).length > 0, 'cannot hold a task that was not accepted yet');
    r = await emp.call({ T: { up: [Object.assign({}, cur, { st: 'Accepted' })], del: [] } });
    r = await emp.call({ T: { up: [Object.assign({}, T(r, h.id), { st: 'On Hold', hp: 'Accepted', hw: 'Waiting for client', ev: { hd: '2030-01-02 10:00' } })], del: [] } });
    ok(T(r, h.id).st === 'On Hold' && T(r, h.id).hw === 'Waiting for client', 'employee puts an accepted task on hold with a reason');
    r = await emp.call({ T: { up: [Object.assign({}, T(r, h.id), { st: 'Completed' })], del: [] } }); ok(T(r, h.id).st === 'On Hold', 'a held task cannot be completed without resuming');
    r = await other.call({ T: { up: [Object.assign({}, T(r, h.id), { st: 'In Progress' })], del: [] } }); ok(T(r, h.id).st === 'On Hold', "another employee cannot resume someone else's task");
    r = await emp.call({ T: { up: [Object.assign({}, T(r, h.id), { st: 'In Progress', hp: '', hw: '' })], del: [] } }); ok(T(r, h.id).st === 'In Progress', 'employee resumes it');
    r = await emp.call({ T: { up: [Object.assign({}, T(r, h.id), { st: 'Bogus' })], del: [] } }); ok(T(r, h.id).st === 'In Progress' && (r.msgs || []).length > 0, 'unknown statuses are refused');
    r = await lead.call({ T: { up: [Object.assign({}, T(r, h.id), { st: 'On Hold', hw: 'mgr hold' })], del: [] } }); ok(T(r, h.id).st === 'On Hold', 'an in-progress task can also be moved to hold');
    r = await lead.call({ T: { up: [Object.assign({}, T(r, h.id), { emp: other.id, st: 'Pending', by: lead.id })], del: [] } }); ok(T(r, h.id).st === 'Pending', 'a manager can reassign a held task');

    console.log('Projects: deadline, edit, rename');
    r = await mgr.call({ PJ: { up: [{ n: 'Gamma', d: 'g', due: '2030-06-30', mem: [emp.id, other.id, 9999] }], del: [] } });
    let p = r.state.PJ.find(x => x.n === 'Gamma'); ok(p && p.due === '2030-06-30' && p.by === mgr.id, 'project saved with deadline and creator');
    ok(p.mem.length === 2 && !p.mem.includes(9999), 'unknown members are dropped');
    r = await mgr.call({ PJ: { up: [{ n: 'Delta', due: 'not-a-date' }], del: [] } }); ok(r.state.PJ.find(x => x.n === 'Delta').due === '', 'an invalid deadline is ignored');
    r = await mgr.call({ PJ: { up: [{ n: 'GAMMA' }], del: [] } }); ok((r.msgs || []).length > 0 && !r.state.PJ.some(x => x.n === 'GAMMA'), 'duplicate project name (any case) is refused');
    const pt = mk({ title: 'In Gamma', emp: emp.id, project: 'Gamma' }); await lead.call({ T: { up: [pt], del: [] } });
    r = await mgr.call({ PJ: { up: [{ n: 'Gamma Prime', d: 'g', due: '2030-07-31', mem: [emp.id], ro: 'Gamma' }], del: ['Gamma'] } });
    ok(r.state.PJ.some(x => x.n === 'Gamma Prime' && x.due === '2030-07-31') && !r.state.PJ.some(x => x.n === 'Gamma'), 'renaming a project keeps one project with the new name and new deadline');
    ok(T(r, pt.id).project === 'Gamma Prime', 'renaming a project moves its tasks with it');
    ok(!r.state.PJ.find(x => x.n === 'Gamma Prime').ro, 'no leftover helper fields');
    r = await mgr.call({ PJ: { up: [], del: ['Gamma Prime'] } }); ok(r.state.PJ.some(x => x.n === 'Gamma Prime') && (r.msgs || []).length > 0, 'a project that still has tasks cannot be deleted');
    r = await mgr.call({ PJ: { up: [], del: ['Delta'] } }); ok(!r.state.PJ.some(x => x.n === 'Delta'), 'an empty project can be deleted');
    r = await emp.call({ PJ: { up: [{ n: 'Gamma Prime', due: '2099-01-01', ro: '' }], del: [] } }); ok(r.state.PJ.find(x => x.n === 'Gamma Prime').due === '2030-07-31', 'employee cannot edit a project');
  } catch (e) { bad++; console.log('ERROR', e) }
  srv.kill(); console.log('\n' + pass + ' passed, ' + bad + ' failed'); process.exit(bad ? 1 : 0);
})();

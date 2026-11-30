// Profile photos (upload, view, remove, who may change whose) and HR adding / editing people.
const { startServer, sleep } = require('./_client'), fs = require('fs'), os = require('os'), path = require('path');
const PORT = process.argv[2] || 3225, base = 'http://127.0.0.1:' + PORT;
let pass = 0, bad = 0; const ok = (c, m) => { c ? pass++ : bad++; console.log(c ? '  PASS' : '  FAIL', m) };
/* a 1x1 JPEG, enough to stand in for a photo */
const JPG = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=';
async function login(u, p) {
  const r = await fetch(base + '/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'wt' }, body: JSON.stringify({ u, p }) });
  const ck = (r.headers.get('set-cookie') || '').split(';')[0], j = await r.json(), H = { 'Content-Type': 'application/json', 'X-Requested-With': 'wt', cookie: ck };
  return { id: j.id, ck,
    state: async () => (await (await fetch(base + '/api/state', { headers: H })).json()).state,
    photo: async b => { const r = await fetch(base + '/api/photo', { method: 'POST', headers: H, body: JSON.stringify(b) }); return { status: r.status, j: await r.json() } },
    img: async (id, v) => fetch(base + '/api/photo/' + id + (v ? '?v=' + v : ''), { headers: { cookie: ck } }),
    sync: async patch => (await fetch(base + '/api/sync', { method: 'POST', headers: H, body: JSON.stringify({ patch }) })).json() };
}
(async () => {
  const PG = !!process.env.DATABASE_URL, DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'wtp-')); let srv = await startServer(PORT, { DATA_DIR: DATA });
  try {
    const a = await login('admin', 'admin123'), b = await login('abinesh', 'emp123'), c = await login('pooja', 'emp123'), h = await login('hr', 'hr123');
    console.log('Your own photo');
    let r = await b.photo({ data: JPG }); ok(r.status === 200 && r.j.pv > 0, 'you can upload your own photo');
    let s = await c.state(), eb = s.E.find(e => e.id === b.id); ok(eb.pv === r.j.pv, 'everyone sees that you have a photo (with a version for caching)');
    let im = await c.img(b.id, eb.pv); ok(im.status === 200 && im.headers.get('content-type') === 'image/jpeg', 'others can load the picture');
    ok(/max-age/.test(im.headers.get('cache-control') || ''), 'the picture can be cached by the browser');
    ok((await fetch(base + '/api/photo/' + b.id)).status === 401, 'signed-in users only');
    ok(!JSON.stringify(s).includes('base64'), 'the picture itself is not sent with every page update');
    console.log('Rules');
    r = await c.photo({ id: b.id, data: JPG }); ok(r.status === 403, "an employee can't change someone else's photo");
    r = await b.photo({ data: 'data:text/html;base64,PGgxPg==' }); ok(r.status === 400, 'only pictures are accepted');
    r = await b.photo({ data: 'data:image/jpeg;base64,' + 'A'.repeat(700000) }); ok(r.status === 413 || r.status === 400, 'very large pictures are refused');
    await b.sync({ E: { up: [Object.assign({}, eb, { pv: 1 })], del: [] } }); s = await c.state(); ok(s.E.find(e => e.id === b.id).pv === eb.pv, 'the photo version cannot be faked through a normal save');
    r = await a.photo({ id: c.id, data: JPG }); ok(r.status === 200, 'Admin can set a photo for someone');
    r = await h.photo({ id: c.id, data: JPG }); ok(r.status === 200, 'HR can set a photo for an employee');
    r = await h.photo({ id: a.id, data: JPG }); ok(r.status === 403, "HR can't change the Admin's photo");
    console.log('Removing');
    r = await b.photo({ data: null }); ok(r.status === 200 && !r.j.pv, 'you can remove your photo');
    s = await c.state(); ok(!('pv' in s.E.find(e => e.id === b.id)), 'others see the initials again'); ok((await c.img(b.id)).status === 404, 'the old picture is gone');
    console.log('Admin edits keep the photo');
    s = await a.state(); const ec = s.E.find(e => e.id === c.id); await a.sync({ E: { up: [Object.assign({}, ec, { phone: '99999' })], del: [] } });
    s = await a.state(); ok(s.E.find(e => e.id === c.id).pv === ec.pv && s.E.find(e => e.id === c.id).phone === '99999', 'editing a person does not drop their photo');
    console.log('HR adds and edits people (the HR screen offers this)');
    const nid = Date.now() % 1e9;
    r = await h.sync({ E: { up: [{ id: nid, name: 'New Hire', u: 'newhire', role: 'Employee', mgr: s.E.find(e => e.u === 'abishek').id, dept: 'Development', desig: 'Trainee', email: '', phone: '' }], del: [] } });
    ok(!r.msgs.length && r.state.E.some(e => e.id === nid), 'HR can add an employee');
    r = await h.sync({ E: { up: [{ id: nid + 1, name: 'Boss', u: 'newboss', role: 'Manager', mgr: 1 }], del: [] } }); ok(r.msgs.length && !r.state.E.some(e => e.id === nid + 1), 'HR cannot add a Manager');
    const en = r.state.E.find(e => e.id === nid);
    r = await h.sync({ E: { up: [Object.assign({}, en, { desig: 'Developer' })], del: [] } }); ok(!r.msgs.length && r.state.E.find(e => e.id === nid).desig === 'Developer', 'HR can edit an employee');
    r = await h.sync({ E: { up: [Object.assign({}, en, { role: 'Admin' })], del: [] } }); ok(r.state.E.find(e => e.id === nid).role === 'Employee', 'HR cannot promote someone to Admin');
    const ea = r.state.E.find(e => e.id === a.id); r = await h.sync({ E: { up: [Object.assign({}, ea, { name: 'Hacked' })], del: [] } }); ok(r.msgs.length && r.state.E.find(e => e.id === a.id).name !== 'Hacked', "HR can't edit the Admin");
    r = await b.sync({ E: { up: [Object.assign({}, en, { desig: 'X' })], del: [] } }); ok(r.msgs.length && r.state.E.find(e => e.id === nid).desig !== 'X', "an employee can't edit other people");
    console.log('Saved to disk');
    const st0 = await c.state(), pc = st0.E.find(e => e.id === c.id).pv;
    if (!PG) { const pf = path.join(DATA, 'blobs', 'photo-' + c.id); ok(fs.existsSync(pf) && fs.readFileSync(pf + '.type', 'utf8') === 'image/jpeg', 'the photo is written to the data folder straight away'); }
    console.log('Attached files are kept apart from the main data');
    const HTML = 'data:text/html;base64,' + Buffer.from('<script>alert(1)</script>').toString('base64'), PDF = 'data:application/pdf;base64,' + Buffer.from('%PDF-1.4 test').toString('base64');
    r = await b.sync({ C: { up: [{ id: 'dm-files', t: 'dm', m: [b.id, c.id], by: b.id, msgs: [{ id: 'm1', by: b.id, tx: 'files', at: Date.now(), fl: [{ id: 'f1', n: 'page.html', ty: 'text/html', sz: 25, d: HTML }, { id: 'f2', n: 'doc.pdf', ty: 'application/pdf', sz: 13, d: PDF }] }], rd: {}, lat: Date.now(), at: Date.now() }], del: [] } });
    const ch = (r.state.C || []).find(x => x.id === 'dm-files'), fl = ch ? ch.msgs[0].fl : [];
    ok(fl.length === 2 && fl.every(f => !f.d && /^\/api\/file\/[a-f0-9]{40}$/.test(f.u)), 'files are stored separately and the message links to them');
    ok(!JSON.stringify(r.state).includes('base64'), 'page updates no longer carry file contents');
    let fr = await fetch(base + fl[0].u, { headers: { cookie: c.ck } }); ok(fr.status === 200 && (await fr.text()).includes('alert(1)'), 'the other person can open the file');
    ok(fr.headers.get('content-type') === 'application/octet-stream' && /attachment/.test(fr.headers.get('content-disposition')) && /sandbox/.test(fr.headers.get('content-security-policy') || ''), 'web pages are only downloaded, never run inside the site');
    fr = await fetch(base + fl[1].u, { headers: { cookie: c.ck } }); ok(fr.headers.get('content-type') === 'application/pdf' && /SAMEORIGIN/.test(fr.headers.get('x-frame-options')), 'PDFs can be previewed in the site');
    ok((await fetch(base + fl[0].u)).status === 401, 'files need sign-in');
    ok((await fetch(base + '/api/file/' + '0'.repeat(40), { headers: { cookie: c.ck } })).status === 404, 'unknown files are not found');
    await sleep(600); /* normal saves are batched for 250 ms (Ctrl+C always saves first) */ srv.kill(); await sleep(300); srv = await startServer(PORT, { DATA_DIR: DATA });
    const c2 = await login('pooja', 'emp123'), st1 = await c2.state(); ok(st1.E.find(e => e.id === c.id).pv === pc, 'after a server restart the person still has their photo');
    const im2 = await c2.img(c.id, pc); ok(im2.status === 200 && (await im2.arrayBuffer()).byteLength > 100, 'and the picture still loads');
    ok(st1.E.some(e => e.u === 'newhire'), 'people HR added are still there after a restart');
    const ch2 = st1.C.find(x => x.id === 'dm-files'); ok(ch2 && (await fetch(base + ch2.msgs[0].fl[1].u, { headers: { cookie: c2.ck } })).status === 200, 'attached files are still there after a restart');
  } catch (e) { bad++; console.log('ERROR', e) }
  srv.kill(); console.log('\n' + pass + ' passed, ' + bad + ' failed'); process.exit(bad ? 1 : 0);
})();

const { startServer, sleep } = require('./_client');
const PORT = process.argv[2] || 3223, base = 'http://127.0.0.1:' + PORT;
let pass = 0, bad = 0; const ok = (c, m) => { c ? pass++ : bad++; console.log(c ? '  PASS' : '  FAIL', m) };
async function login(u, p) {
  const r = await fetch(base + '/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'wt' }, body: JSON.stringify({ u, p }) });
  const ck = (r.headers.get('set-cookie') || '').split(';')[0], j = await r.json(), H = { 'Content-Type': 'application/json', 'X-Requested-With': 'wt', cookie: ck };
  return { id: j.id, ck, state: async () => (await fetch(base + '/api/state', { headers: H })).json(), set: async b => { const r = await fetch(base + '/api/presence', { method: 'POST', headers: H, body: JSON.stringify(b) }); return { status: r.status, j: await r.json() } },
    sync: async patch => (await fetch(base + '/api/sync', { method: 'POST', headers: H, body: JSON.stringify({ patch }) })).json() };
}
async function listen(ck, ms) { const ac = new AbortController(), r = await fetch(base + '/api/stream', { headers: { cookie: ck }, signal: ac.signal }); let txt = ''; const rd = r.body.getReader(), dec = new TextDecoder(), t = setTimeout(() => ac.abort(), ms);
  const done = (async () => { try { for (;;) { const { value, done } = await rd.read(); if (done) break; txt += dec.decode(value) } } catch (e) {} clearTimeout(t); return txt })(); return { text: () => done, stop: () => ac.abort() } }
(async () => {
  const srv = await startServer(PORT, { PRES_TTL_MS: '900' });
  try {
    const a = await login('babu', 'manager123'), b = await login('abinesh', 'emp123'), c = await login('pooja', 'emp123');
    console.log('Online / offline');
    let r = await a.state(); ok(r.pr && r.pr[a.id] && r.pr[a.id][0] === 'a', 'you appear Available once you are using the site'); ok(r.ps === 'available', 'your own chosen status is sent back');
    ok(r.pr[b.id][0] === 'o' && r.pr[c.id][0] === 'o', 'people who have not used the site yet appear Offline');
    await b.state(); r = await a.state(); ok(r.pr[b.id][0] === 'a', 'a person using the site appears Available to others');
    await sleep(1300); r = await a.state(); ok(r.pr[b.id][0] === 'o' && r.pr[b.id][1] > 1000, 'goes Offline after being idle, with a “last seen” time');
    console.log('Choosing a status');
    await b.state(); r = await b.set({ s: 'busy' }); ok(r.status === 200 && r.j.ps === 'busy' && r.j.pr[b.id][0] === 'b', 'Busy'); r = await a.state(); ok(r.pr[b.id][0] === 'b', 'others see Busy');
    await b.set({ s: 'away' }); r = await a.state(); ok(r.pr[b.id][0] === 'y', 'Away');
    await b.set({ s: 'offline' }); r = await a.state(); ok(r.pr[b.id][0] === 'o', 'Appear offline hides you from others'); r = await b.state(); ok(r.ps === 'offline', 'but you still see your own choice');
    await b.set({ s: 'available' }); r = await a.state(); ok(r.pr[b.id][0] === 'a', 'back to Available');
    r = await b.set({ s: 'sleeping' }); ok(r.status === 400, 'unknown statuses are refused');
    const anon = await fetch(base + '/api/presence', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'wt' }, body: '{"s":"busy"}' }); ok(anon.status === 401, 'signed-in users only');
    console.log('Idle → Away');
    await b.set({ auto: 'away' }); r = await a.state(); ok(r.pr[b.id][0] === 'y', 'idle on the page shows Away'); await b.set({ s: 'busy' }); r = await a.state(); ok(r.pr[b.id][0] === 'b', 'a chosen status wins over idle');
    await b.set({ s: 'available', auto: '' }); r = await a.state(); ok(r.pr[b.id][0] === 'a', 'back at the keyboard → Available');
    console.log('In a call');
    r = await a.sync({ K: { up: [{ id: 'kp1', to: [b.id] }], del: [] } }); const k = r.state.K.find(x => x.id === 'kp1');
    await b.sync({ K: { up: [Object.assign({}, k, { r: { [b.id]: { s: 'acc' } } })], del: [] } }); r = await a.state(); ok(r.pr[b.id][0] === 'c' && r.pr[a.id][0] === 'c', 'both people show “In a call”');
    await b.set({ s: 'busy' }); r = await a.state(); ok(r.pr[b.id][0] === 'b', 'Busy stays Busy during a call'); await b.set({ s: 'available' });
    await a.sync({ K: { up: [Object.assign({}, k, { st: 'Ended' })], del: [] } }); r = await a.state(); ok(r.pr[b.id][0] === 'a', 'back to Available when the call ends');
    console.log('Live updates');
    const ls = await listen(a.ck, 3000); await sleep(400); const cs = await listen(c.ck, 1500); await sleep(500); await c.set({ s: 'busy' });
    const txt = await ls.text(); ok(new RegExp('event: pr\\ndata: .*"' + c.id + '":\\["a",0\\]').test(txt), 'others are told instantly when someone comes online'); ok(new RegExp('event: pr\\ndata: .*"' + c.id + '":\\["b",0\\]').test(txt), 'and when someone changes status');
    cs.stop(); await sleep(1400); r = await a.state(); ok(r.pr[c.id][0] === 'o', 'closing the page makes them Offline once their activity times out');
  } catch (e) { bad++; console.log('ERROR', e) }
  srv.kill(); console.log('\n' + pass + ' passed, ' + bad + ' failed'); process.exit(bad ? 1 : 0);
})();

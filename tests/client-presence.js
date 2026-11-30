// Online status as people see it: top-bar menu, dots and labels in chat and Calls, live updates, idle → Away.
const { makeClient, startServer, sleep } = require('./_client');
const PORT = process.argv[2] || 3224;
let pass = 0, bad = 0; const ok = (c, m) => { c ? pass++ : bad++; console.log(c ? '  PASS' : '  FAIL', m) };
const hs = (html, label) => { const vm = require('vm'); const hh = [...html.matchAll(/ on\w+="([^"]*)"/g)].map(m => m[1]); let b = 0; hh.forEach(h => { try { new vm.Script(h) } catch (e) { b++ } }); ok(hh.length > 0 && !b, label + ': ' + hh.length + ' buttons all valid') };
(async () => {
  const srv = await startServer(PORT);
  try {
    const a = makeClient(0), b = makeClient(0); await a.login('babu', 'manager123'); await b.login('abinesh', 'emp123'); await a.refresh(); await b.refresh();
    const aid = a.run('uid'), bid = b.run('uid');
    console.log('Top bar');
    ok(/class="pst"/.test(a.el('me').innerHTML) && /Available/.test(a.el('me').innerHTML) && /sdt sdt-a/.test(a.el('me').innerHTML), 'your avatar has a green dot and a status button showing “Available”');
    a.run('onlMenu({stopPropagation:function(){}})'); const mh = a.el('pm').innerHTML; ok(/Set your status/.test(mh) && ['Available', 'Busy', 'Away', 'Appear offline'].every(x => mh.includes(x)) && /✓/.test(mh), 'menu offers Available / Busy / Away / Appear offline'); hs(mh, 'status menu');
    console.log('Chat');
    a.run('startDM(' + bid + ')'); a.run('page="chat";render()'); a.el('ci').value = 'hi'; a.run('sendMsg()'); await a.settle(); await a.refresh(); await b.refresh();
    const list = () => a.run('clistHtml()'), head = () => a.run('headHtml(D.C.filter(function(c){return c.t=="dm"})[0])');
    ok(/sdt sdt-a/.test(list()) && /Available/.test(head()), 'chat list shows a green dot and the chat header says “Available” for someone online');
    a.run('setOnl("busy")'); await a.settle(); await b.refresh(); b.run('openC(D.C.filter(function(c){return c.t=="dm"})[0].id)');
    ok(/sdt sdt-b/.test(b.run('clistHtml()')) && /Busy/.test(b.run('headHtml(D.C.filter(function(c){return c.t=="dm"})[0])')), 'when Babu sets Busy, Abinesh sees a red dot and “Busy” in the chat'); ok(/Busy/.test(a.el('me').innerHTML), 'and Babu’s own button says Busy');
    b.st.es.l.pr({ data: JSON.stringify({ [aid]: ['y', 0], [bid]: ['a', 0] }) }); ok(/sdt sdt-y/.test(b.run('clistHtml()')) && /Away/.test(b.run('headHtml(D.C.filter(function(c){return c.t=="dm"})[0])')), 'a live update from the server changes the dot straight away (no refresh)');
    b.st.es.l.pr({ data: JSON.stringify({ [aid]: ['o', Date.now() - 5 * 60000], [bid]: ['a', 0] }) }); ok(/sdt sdt-o/.test(b.run('clistHtml()')) && /Offline · last seen/.test(b.run('headHtml(D.C.filter(function(c){return c.t=="dm"})[0])')), 'offline shows a grey ring and “last seen”');
    b.run('newGroup()'); b.el('gn').value = 'Team'; b.ctx.__pick = [aid]; b.run('mkGroup()'); const g = b.run('headHtml(D.C.filter(function(c){return c.t=="group"})[0])'); ok(/1 online|2 online/.test(g) && /2 members/.test(g), 'group header says how many members are online');
    hs(b.run('clistHtml()'), 'chat list'); hs(b.run('newChat(),$("md").innerHTML'), 'new chat picker');
    console.log('Calls page and pickers');
    b.run('page="calls";render()'); const ch = b.el('v').innerHTML; ok(/class="cp"/.test(ch) && /sdt sdt-/.test(ch) && /(Available|Offline)/.test(ch), 'Calls page shows each person’s status'); hs(ch, 'Calls page');
    const order = [...ch.matchAll(/<div class="cp">.*?sdt sdt-(\w)/g)].map(m => m[1]), firstOff = order.indexOf('o'); ok(order.length > 3 && (firstOff === -1 || order.slice(firstOff).every(x => x === 'o')), 'people who are online are listed first');
    b.run('closeM()'); b.run('mnInput');
    console.log('Your own choices');
    b.run('setOnl("offline")'); ok(b.run('onlOf(uid)') === 'o' && /Appear offline/.test(b.el('me').innerHTML), '“Appear offline” shows on your own button'); await b.settle(); await a.refresh(); ok(a.run('onlOf(' + bid + ')') === 'o', 'and others see you as Offline'); b.run('setOnl("available")'); await b.settle();
    b.run('LA=Date.now()-7e5;idleTick()'); await sleep(250); await a.refresh(); ok(a.run('onlOf(' + bid + ')') === 'y', 'ten minutes with no activity shows you as Away'); b.run('LA=Date.now();idleTick()'); await sleep(250); await a.refresh(); ok(a.run('onlOf(' + bid + ')') === 'a', 'and back to Available when you return');
    console.log('Calling someone offline');
    const cl = makeClient(0); await cl.login('babu', 'manager123'); const idle = cl.run('D.E.filter(function(e){return e.u=="silambarasan"})[0].id'); await cl.refresh(); cl.run('startCall([' + idle + '],0)'); ok(/Appears offline/.test(cl.el('cout').innerHTML), 'the “Calling…” card warns when the person appears offline');
    for (const pg of ['dash', 'chat', 'calls', 'meet', 'att']) { let e = ''; try { a.run('page="' + pg + '";render()') } catch (x) { e = x.message } ok(!e, pg + ' page renders with status dots' + (e ? ' – ' + e : '')) }
  } catch (e) { bad++; console.log('ERROR', e) }
  srv.kill(); console.log('\n' + pass + ' passed, ' + bad + ' failed'); process.exit(bad ? 1 : 0);
})();

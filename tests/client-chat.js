// Chat end to end (real page code + real server, fake DOM): start a chat, send, tag, reply, react, delete, group, call from chat.
// This test exists because a helper added for meetings once replaced the app's own t12() time function and broke every chat message.
const { makeClient, startServer, sleep } = require('./_client');
const PORT = process.argv[2] || 3222;
let pass = 0, bad = 0; const ok = (c, m) => { c ? pass++ : bad++; console.log(c ? '  PASS' : '  FAIL', m) };
(async () => {
  const srv = await startServer(PORT);
  try {
    const a = makeClient(0), b = makeClient(0), c = makeClient(0); await a.login('babu', 'manager123'); await b.login('abinesh', 'emp123'); await c.login('madhan', 'emp123');
    const aid = a.run('uid'), bid = b.run('uid'), cid = c.run('uid'), safe = (cl, code) => { try { return { v: cl.run(code) } } catch (e) { return { err: String(e.message) } } };
    console.log('Times');
    ok(/\d/.test(a.run('t12(Date.now())')) && /(AM|PM|:)/i.test(a.run('t12(Date.now())')), 'the app’s own time formatter t12(timestamp) still works');
    ok(a.run('mt12("14:05")') === '2:05 PM' && a.run('mt12("00:30")') === '12:30 AM', 'meeting times use their own helper (mt12)');
    console.log('Direct chat');
    a.run('startDM(' + bid + ')'); a.run('page="chat";render()');
    a.el('ci').value = 'Hello @Abinesh see https://example.com/x?a=1&b=2 and <b>bold</b> :)';
    let r = safe(a, 'sendMsg();D.C.filter(function(c){return c.t=="dm"})[0].msgs.length'); ok(r.v === 1, 'message is sent' + (r.err ? ' – ' + r.err : ''));
    await a.settle();
    const mh = a.el('cmsg').innerHTML; ok(/Hello/.test(mh) && /&lt;b&gt;bold&lt;\/b&gt;/.test(mh) && !/<b>bold<\/b>/.test(mh), 'message shows, and HTML typed in it is shown as text (not run)');
    ok(/<a href="https:\/\/example\.com\/x\?a=1&amp;b=2"/.test(mh), 'links are clickable'); ok(/<b class="mn">@Abinesh<\/b>/.test(mh), 'the tagged name is highlighted');
    ok(/\d:\d\d/.test(mh) && !/undefined|NaN/.test(mh), 'each message shows its time');
    await b.refresh(); ok(b.run('unreadC()') === 1, 'the other person sees 1 unread'); ok(b.run('D.N').some(n => /Babu/.test(n.tx) && /mention|message/i.test(n.tx)), 'and is told about the tag / message');
    b.run('openC(D.C.filter(function(c){return c.t=="dm"})[0].id)'); const bh = b.run('msgsHtml(D.C.filter(function(c){return c.t=="dm"})[0])'); ok(/Hello/.test(bh) && /mnt/.test(bh), 'opens the chat; the tagged message is marked for them');
    b.el('ci').value = 'Got it'; r = safe(b, 'sendMsg();D.C.filter(function(c){return c.t=="dm"})[0].msgs.length'); ok(r.v === 2, 'reply is sent' + (r.err ? ' – ' + r.err : ''));
    await b.settle(); await a.refresh(); ok(a.run('D.C.filter(function(c){return c.t=="dm"})[0].msgs.length') === 2, 'it arrives');
    const dmId = b.run('D.C.filter(function(c){return c.t=="dm"})[0].id'), m0 = b.run('D.C.filter(function(c){return c.t=="dm"})[0].msgs[0].id');
    r = safe(b, 'rxToggle("' + dmId + '","' + m0 + '","👍");D.C.filter(function(c){return c.t=="dm"})[0].msgs[0].rx["👍"].length'); ok(r.v === 1, 'reaction works' + (r.err ? ' – ' + r.err : ''));
    r = safe(b, 'replyTo("' + dmId + '","' + m0 + '");RP&&RP.id'); ok(r.v === m0, 'reply-to works'); b.el('ci').value = 'quoted'; safe(b, 'sendMsg()'); ok(/tm-q/.test(b.run('msgsHtml(D.C.filter(function(c){return c.t=="dm"})[0])')), 'quoted reply shows the original');
    const mine = b.run('D.C.filter(function(c){return c.t=="dm"})[0].msgs.filter(function(m){return m.by==uid})[0].id'); safe(b, 'msgDel("' + dmId + '","' + mine + '");swEnd(true)'); ok(/This message was deleted/.test(b.run('msgsHtml(D.C.filter(function(c){return c.t=="dm"})[0])')), 'delete works');
    ok(/callChat/.test(b.run('headHtml(D.C.filter(function(c){return c.t=="dm"})[0])')) && /class="rbt ph"/.test(b.run('headHtml(D.C.filter(function(c){return c.t=="dm"})[0])')), 'chat header has audio and video call buttons');
    console.log('Group chat');
    a.run('newGroup()'); a.el('gn').value = 'Cloud team'; a.ctx.__pick = [bid, cid]; r = safe(a, 'mkGroup();D.C.filter(function(c){return c.t=="group"&&c.n=="Cloud team"})[0].m.length'); ok(r.v === 3, 'group is created with 3 people' + (r.err ? ' – ' + r.err : ''));
    await a.settle(); const gid = a.run('D.C.filter(function(c){return c.n=="Cloud team"})[0].id');
    a.el('ci').value = '@Madhan please check, @everyone standup at 10'; r = safe(a, 'sendMsg();D.C.filter(function(c){return c.n=="Cloud team"})[0].msgs.length'); ok(r.v === 2, 'group message sent' + (r.err ? ' – ' + r.err : ''));
    await a.settle(); await c.refresh(); await b.refresh();
    ok(c.run('mentions(D.C.filter(function(c){return c.n=="Cloud team"})[0],D.C.filter(function(c){return c.n=="Cloud team"})[0].msgs[1].tx,uid)') === true, 'Madhan is tagged'); ok(c.run('D.N').some(n => /mention|Cloud team/i.test(n.tx)), 'Madhan gets an alert');
    ok(b.run('mentions(D.C.filter(function(c){return c.n=="Cloud team"})[0],D.C.filter(function(c){return c.n=="Cloud team"})[0].msgs[1].tx,uid)') === true, '@everyone reaches Abinesh too');
    console.log('Call from chat');
    r = safe(a, 'callChat("' + gid + '",0);D.K.length'); ok(r.v === 1, 'group call starts from the chat' + (r.err ? ' – ' + r.err : '')); await a.settle();
    ok(/started an audio call/.test(a.run('msgsHtml(D.C.filter(function(c){return c.n=="Cloud team"})[0])')), 'chat shows “started an audio call”');
    await c.refresh(); c.run('callTick()'); ok(/Incoming audio call/.test(c.el('cring').innerHTML), 'group members get the incoming-call card');
    console.log('Other screens still format times');
    for (const pg of ['chat', 'att', 'dash', 'meet', 'calls']) { const rr = safe(b, 'page="' + pg + '";render();$("v").innerHTML'); ok(!rr.err && !/undefined|NaN|\[object/.test(rr.v), pg + ' page renders' + (rr.err ? ' – ' + rr.err : '')) }
  } catch (e) { bad++; console.log('ERROR', e) }
  srv.kill(); console.log('\n' + pass + ' passed, ' + bad + ' failed'); process.exit(bad ? 1 : 0);
})();

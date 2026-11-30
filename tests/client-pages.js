// Opens every page of the site as every kind of user and fails on script errors or broken text (undefined / NaN / [object]).
const { makeClient, startServer } = require('./_client');
const PORT = process.argv[2] || 3218;
let pass = 0, bad = 0; const ok = (c, m) => { c ? pass++ : bad++; console.log(c ? '  PASS' : '  FAIL', m) };
const USERS = [['admin', 'admin123'], ['babu', 'manager123'], ['jeyaram', 'lead123'], ['abishek', 'lead123'], ['ceo', 'ceo123'], ['hr', 'hr123'], ['abinesh', 'emp123']];
(async () => {
  const srv = await startServer(PORT);
  try {
    for (const [u, p] of USERS) {
      console.log(u);
      const c = makeClient(0); await c.login(u, p); if (!c.run('uid')) { ok(false, u + ' could not sign in'); continue }
      if (c.run('typeof D.me!=="undefined"?0:0') === undefined) {}
      const pages = c.run('navFor().map(function(n){return n[0]})'); ok(pages.includes('calls') && pages.includes('meet'), 'menu has Meetings and Calls (' + pages.length + ' pages)');
      for (const pg of pages) {
        const r = c.run('(function(){try{page="' + pg + '";render();return{h:$("v").innerHTML}}catch(e){return{err:String(e&&e.stack||e)}}})()');
        if (r.err) { ok(false, pg + ' → ' + r.err.split('\n').slice(0, 2).join(' | ')); continue }
        const bad2 = (r.h.match(/undefined|NaN|\[object|null</g) || []);
        ok(r.h.length > 50 && !bad2.length, pg + ' renders' + (bad2.length ? ' — contains ' + [...new Set(bad2)].join(',') : ''));
      }
    }
  } catch (e) { bad++; console.log('ERROR', e) }
  srv.kill(); console.log('\n' + pass + ' passed, ' + bad + ' failed'); process.exit(bad ? 1 : 0);
})();

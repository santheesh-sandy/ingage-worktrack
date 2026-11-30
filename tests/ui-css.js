// Guards against style mistakes that break the look of existing screens (found by a screenshot): class-name clashes, wrong colour scheme, menu icons.
const fs = require('fs'), path = require('path');
const { makeClient, startServer } = require('./_client');
const PORT = process.argv[2] || 3221;
let pass = 0, bad = 0; const ok = (c, m) => { c ? pass++ : bad++; console.log(c ? '  PASS' : '  FAIL', m) };
const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8'), css = html.match(/<style>([\s\S]*?)<\/style>/)[1];
const rules = [...css.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}@][^{}]*)\{([^{}]*)\}/g)].map(m => [m[1].trim(), m[2]]);
(async () => {
  console.log('Styles');
  const only = sel => rules.filter(r => r[0].split(',').map(x => x.trim()).includes(sel));
  const rb = only('.rb'); ok(rb.length === 1 && /padding:1px 9px/.test(rb[0][1]) && !/width:\d+px/.test(rb[0][1]), 'role badge (.rb) keeps its own small-pill style – nothing else restyles it');
  ok(only('.sw').length === 0, 'legend swatch class (.sw) is not restyled by the new toggle switch');
  ok(!/<meta name="color-scheme"/.test(html), 'no page-wide colour-scheme tag (it made scrollbars dark in the light theme)');
  ok(/:root\{[^}]*color-scheme:light/.test(css) && /:root\[data-theme="dark"\]\{[^}]*color-scheme:dark/.test(css) && /:root\[data-theme="light"\]\{color-scheme:light\}/.test(css), 'light theme asks for light scrollbars/controls, dark theme for dark');
  ok(/scrollbar-color:var\(--sb\)/.test(css), 'scrollbars are slim and follow the theme');
  ok(/@media\(max-width:1180px\)\{#me \.rb\{display:none\}/.test(css), 'top bar drops the role label on narrow windows instead of overlapping');
  ok(/#me\{display:flex[^}]*flex:none/.test(css), 'user name block never shrinks under the Logout button');
  ok(/\.top #q\{min-width:0\}/.test(css), 'search box shrinks first when the top bar is tight');
  console.log('Code');
  const script = html.match(/<script>([\s\S]*?)<\/script>/g).pop(), names = [...script.matchAll(/^function ([\w$]+)\(/gm)].map(m => m[1]), seen = {}; names.forEach(n => { seen[n] = (seen[n] || 0) + 1 });
  const dup = Object.keys(seen).filter(n => seen[n] > 1); ok(!dup.length, 'no function is defined twice (a second one silently replaces the first)' + (dup.length ? ': ' + dup.join(', ') : ''));
  const srv = await startServer(PORT);
  try {
    for (const [u, p, n] of [['abinesh', 'emp123', 'Employee'], ['babu', 'manager123', 'Manager'], ['admin', 'admin123', 'Admin'], ['hr', 'hr123', 'HR'], ['ceo', 'ceo123', 'CEO']]) {
      const c = makeClient(0); await c.login(u, p); c.run('render()');
      const nav = c.el('nav').innerHTML, items = c.run('navFor().length');
      ok((nav.match(/<svg/g) || []).length === items, n + ': all ' + items + ' menu items use the same line-icon style');
      ok(/<span class="rb" style="[^"]*">/.test(c.el('me').innerHTML), n + ': top bar shows the role as a pill');
    }
  } catch (e) { bad++; console.log('ERROR', e) }
  srv.kill(); console.log('\n' + pass + ' passed, ' + bad + ' failed'); process.exit(bad ? 1 : 0);
})();

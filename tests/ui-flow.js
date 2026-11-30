// Browser (UI) test. Needs Playwright:  npm i -D playwright && npx playwright install chromium
// Usage: node tests/ui-flow.js [port] [screenshotDir]
const { spawn } = require('child_process'), fs = require('fs'), os = require('os'), path = require('path');
const { chromium } = require('playwright');
const ROOT = path.join(__dirname, '..'), PORT = process.argv[2] || 3214, SHOTS = process.argv[3] || '', DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'wt4-')), base = 'http://127.0.0.1:' + PORT;
let pass = 0, bad = 0; const ok = (c, m) => { c ? pass++ : bad++; console.log(c ? '  PASS' : '  FAIL', m) };
const errors = [];
async function openAs(browser, u, p) {
  const ctx = await browser.newContext({ viewport: { width: 1400, height: 950 } }), page = await ctx.newPage();
  page.on('pageerror', e => errors.push(u + ': ' + e.message)); page.on('console', m => { if (m.type() === 'error' && !/ERR_TUNNEL|ERR_NAME|ERR_INTERNET|fonts/.test(m.text() + (m.location().url || ''))) errors.push(u + ' console: ' + m.text()) });
  await page.goto(base); await page.fill('#lu', u); await page.fill('#lp', p); await page.click('.sin'); await page.waitForSelector('#nav a');
  return page;
}
const nav = (page, t) => page.click('#nav a:has-text("' + t + '")');
const shot = async (page, n) => { if (SHOTS) await page.waitForTimeout(900), await page.screenshot({ path: path.join(SHOTS, n + '.png') }) };
const rows = page => page.$$eval('#v tbody tr.hv', r => r.length);
(async () => {
  const srv = spawn('node', [path.join(ROOT, 'server.js')], { env: Object.assign({}, process.env, { PORT, DATA_DIR: DATA }), stdio: 'pipe' });
  for (let i = 0; i < 100; i++) { try { if ((await fetch(base + '/api/health')).ok) break } catch (e) {} await new Promise(r => setTimeout(r, 100)); }
  const browser = await chromium.launch();
  try {
    const lead = await openAs(browser, 'abishek', 'lead123');
    const today = await lead.evaluate(() => dy(0)), d20 = await lead.evaluate(() => dy(20)), d40 = await lead.evaluate(() => dy(40));
    await nav(lead, 'Projects & Tasks');

    console.log('Projects: create + edit with deadline');
    await lead.click('button:has-text("+ New Project")');
    await lead.fill('#pj_n', 'Website Revamp'); await lead.fill('#pj_d', 'New site'); await lead.fill('#pj_due', d40);
    await lead.click('#tpc_pjm .tc'); // whole Development team
    ok((await lead.textContent('#tpn_pjm')).includes('11 of 11'), 'project team: one click on the team selects all 11');
    await shot(lead, '1-project-form');
    await lead.click('button:has-text("Create project")'); await lead.waitForSelector('.pj:has-text("Website Revamp")');
    ok((await lead.textContent('.pj:has-text("Website Revamp")')).includes('Deadline ' + d40), 'project card shows the deadline');
    ok((await lead.textContent('.pj:has-text("Website Revamp")')).includes('by Abishek V'), 'project card shows who set it up');
    await lead.click('.pj:has-text("Website Revamp") .pe'); await lead.fill('#pj_n', 'Website Redesign'); await lead.fill('#pj_due', d20);
    await lead.click('button:has-text("Save changes")'); await lead.waitForSelector('.pj:has-text("Website Redesign")');
    ok((await lead.textContent('.pj:has-text("Website Redesign")')).includes('Deadline ' + d20), 'editing a project changes its name and deadline');
    ok(!(await lead.$('.pj:has-text("Website Revamp")')), 'old project name is gone');

    console.log('Assign: whole team');
    await lead.click('button:has-text("+ New Task")'); // header button
    await lead.fill('#f_t', 'Build homepage'); await lead.selectOption('#f_pr', 'Website Redesign');
    ok((await lead.textContent('#f_ph')).includes('Project deadline: ' + d20), 'task form shows the project deadline');
    ok((await lead.textContent('#f_ph')).includes('Select project team (11)'), 'task form offers the project team shortcut');
    await lead.fill('#f_d', today);
    await lead.click('#tpc_asg .tc');
    ok((await lead.textContent('#tpn_asg')).includes('11 of 11'), 'one click on "Development" selects all 11 members');
    await shot(lead, '2-assign-form');
    await lead.click('#tp_asg button:has-text("Clear")'); ok((await lead.textContent('#tpn_asg')).includes('Nobody selected'), 'Clear empties the selection');
    await lead.click('button:has-text("Assign task")'); ok(await lead.$('#sw .okp') === null && (await lead.textContent('#sw .swp')).includes('Choose at least one person'), 'cannot assign without choosing anyone (SweetAlert warning)'); await lead.click('#sw .sw-ok');
    await lead.click('#tpc_asg .tc'); await lead.click('button:has-text("Assign task")');
    await lead.waitForSelector('#sw .okp');
    const pop = await lead.textContent('#sw .swp');
    ok(pop.includes('Task assigned successfully') && pop.includes('everyone in your team (11 people)'), 'success pop-up says the task went to everyone (11)');
    await shot(lead, '3-success-popup');
    await lead.click('#sw .sw-ok');
    ok(await rows(lead) === 11, 'task list shows 11 copies (one per member)');

    console.log('Assign: some people / one person');
    await lead.click('button:has-text("+ New Task")'); await lead.fill('#f_t', 'Fix bugs'); await lead.fill('#f_d', d20);
    await lead.fill('#tps_asg', 'madhan'); await lead.click('#tpl_asg label.gr:has-text("Madhan") input');
    await lead.fill('#tps_asg', 'pooja'); await lead.click('#tpl_asg label.gr:has-text("Pooja") input');
    ok((await lead.textContent('#tpn_asg')).includes('2 of 11'), 'individual people can be picked one by one (2 of 11)');
    await lead.click('button:has-text("Assign task")'); await lead.waitForSelector('#sw .okp');
    ok((await lead.textContent('#sw .swp')).includes('2 of 11 in Abishek V’s team'), 'pop-up describes a partial team');
    await lead.click('#sw .sw-ok');
    await lead.click('button:has-text("+ New Task")'); await lead.fill('#f_t', 'Solo job'); await lead.fill('#f_d', d20);
    await lead.fill('#tps_asg', 'divya'); await lead.click('#tpl_asg label.gr:has-text("Divya") input');
    await lead.click('button:has-text("Assign task")'); await lead.waitForSelector('#sw .okp');
    ok((await lead.textContent('#sw .swp')).includes('Divya has been notified'), 'one person: pop-up names them');
    await lead.click('#sw .sw-ok');
    ok(await rows(lead) === 14, '11 + 2 + 1 tasks in the list');

    console.log('Date / weekly filter');
    await lead.selectOption('.fp select[aria-label="Period"]', 'day');
    ok(await rows(lead) === 11, 'Today (by due date) shows the 11 tasks due today');
    await lead.selectOption('.fp select[aria-label="Period"]', 'week'); const wk = await lead.textContent('.fp .rl'); ok(/This week/.test(wk) && await rows(lead) >= 11, 'This week shows ' + wk);
    await lead.click('.fp button[aria-label="Next"]'); const wk2 = await lead.textContent('.fp .rl'); ok(/Next week/.test(wk2), 'week arrows move to next week (' + wk2 + ')');
    await lead.click('.fp button[aria-label="Previous"]'); await lead.click('.fp button[aria-label="Previous"]'); ok(/Last week/.test(await lead.textContent('.fp .rl')) && await rows(lead) === 0, 'last week is empty');
    await lead.selectOption('.fp select[aria-label="Period"]', 'custom'); await lead.fill('.fp input[aria-label="From"]', d20); await lead.fill('.fp input[aria-label="To"]', d20);
    ok(await rows(lead) === 3, 'custom range on one day shows the 3 tasks due then');
    await shot(lead, '4-date-filter');
    await lead.selectOption('.fp select[aria-label="Filter dates by"]', 'as'); await lead.fill('.fp input[aria-label="From"]', today); await lead.fill('.fp input[aria-label="To"]', today);
    ok(await rows(lead) === 14, 'filtering by assigned date shows everything assigned today');
    await lead.click('.fp .fchips button.clr'); ok(await rows(lead) === 14, 'Clear removes the date filter');

    console.log('Edit + reassign a task');
    await lead.click('#v .tabs button:has-text("Assigned")');
    const first = await lead.$('#v tbody tr.hv'), oldName = (await first.$eval('td:nth-child(2)', e => e.firstChild.nextSibling ? e.textContent : e.textContent)).replace(/Team Member|Employee/g, '').trim().split(/\s{2,}|\n/)[0];
    const title = (await first.$eval('a.tt', e => e.textContent));
    await first.$eval('button:has-text("✎ Edit")', b => b.click());
    await lead.waitForSelector('#e_t'); ok((await lead.inputValue('#e_t')) === title, 'edit form is filled with the current task');
    const cur = await lead.$eval('#e_e', e => e.value);
    const other = await lead.$$eval('#e_e option', (o, c) => o.map(x => x.value).find(v => v !== c), cur);
    await lead.fill('#e_d', d40); await lead.selectOption('#e_e', other);
    ok(await lead.isVisible('#e_rw'), 'a reason box appears when the person changes'); await lead.fill('#e_rs', 'Balancing workload');
    await shot(lead, '5-edit-task');
    await lead.click('button:has-text("Save changes")'); await lead.waitForSelector('#sw .okp');
    ok((await lead.textContent('#sw .swp h2')) === 'Task reassigned', 'reassign shows a success pop-up');
    await lead.click('#sw .sw-ok');
    // find who it was originally
    const users = await lead.evaluate(({ cur }) => ({ old: emp(cur).u, name: emp(cur).name }), { cur });

    console.log('Previous employee gets the notification');
    const oldEmp = await openAs(browser, users.old, 'emp123');
    await oldEmp.waitForSelector('#bg', { state: 'visible', timeout: 8000 }).catch(() => {});
    await oldEmp.waitForFunction(() => /reassigned your task/.test(JSON.stringify(D.N)), null, { timeout: 8000 });
    await oldEmp.click('#bellb'); const np = await oldEmp.textContent('#np');
    ok(/reassigned your task/.test(np) && /Balancing workload/.test(np), users.name + ' sees “your task was reassigned” with the reason');
    await shot(oldEmp, '6-notification');

    console.log('Employee: On Hold');
    const emp = await openAs(browser, 'dhivya', 'emp123'); await nav(emp, 'My Tasks');
    await emp.click('#v button:has-text("✔ Accept")'); await emp.waitForSelector('#v button:has-text("⏸ Hold")');
    await emp.click('#v button:has-text("⏸ Hold")'); await emp.fill('#swin', 'Waiting for design assets'); await emp.click('button:has-text("Confirm")');
    await emp.waitForSelector('#v .lv.Hold'); ok(true, 'accepted task can be put on hold (status badge shows)');
    await shot(emp, '7-on-hold');
    await emp.click('#v .tabs button:has-text("On hold")'); ok(await rows(emp) === 1, 'On hold tab lists the paused task');
    await emp.click('#v tbody a.tt'); await emp.waitForSelector('#md .hb'); ok((await emp.textContent('#md .hb')).includes('Waiting for design assets'), 'task window shows the hold reason');
    await emp.click('#md button:has-text("Close")');
    await lead.waitForFunction(() => D.N.some(n => /put the task/.test(n.tx)), null, { timeout: 8000 }); ok(true, 'assigner is notified about the hold');
    await emp.click('#v button:has-text("▶ Resume")'); await emp.waitForFunction(() => !document.querySelector('#v .lv.Hold'));
    ok(true, 'resume brings it back');
    ok((await emp.evaluate(() => tk(D.T.filter(t => t.emp == uid && t.st !== 'Pending')[0].id).st)) === 'Accepted', 'resuming returns to its previous status (Accepted)');

    console.log('No script errors');
    ok(errors.length === 0, 'no JavaScript errors in any session' + (errors.length ? ': ' + errors.slice(0, 3).join(' | ') : ''));
  } catch (e) { bad++; console.log('ERROR', e.message.split('\n').slice(0, 6).join('\n')); if (errors.length) console.log(errors.slice(0, 5)) }
  await browser.close(); srv.kill(); console.log('\n' + pass + ' passed, ' + bad + ' failed'); process.exit(bad ? 1 : 0);
})();

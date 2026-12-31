// The character creator: a new player lands in it, one question a screen, for all twelve playbooks; leaving and coming back; the Build list; the addresses people share.
const fs = require('fs'), path = require('path'), http = require('http');
fs.mkdirSync(path.join(__dirname, 'out'), { recursive: true });
const { chromium } = require('playwright');
const root = path.join(__dirname, '..'), results = [], errs = [];
const check = (name, ok, extra) => results.push([ok ? 'PASS' : 'FAIL', name, extra === undefined ? '' : String(extra)]);
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.webmanifest': 'application/json' };
const web = http.createServer((q, r) => {
  let f = decodeURIComponent(q.url.split('?')[0]); if (f === '/') f = '/index.html';
  const p = path.join(root, f);
  if (!p.startsWith(root) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) { r.writeHead(404); return r.end(); }
  r.writeHead(200, { 'content-type': MIME[path.extname(p)] || 'application/octet-stream' }); fs.createReadStream(p).pipe(r);
});
const PB = fs.readdirSync(path.join(root, 'data')).filter(f => f.endsWith('.json')).map(f => JSON.parse(fs.readFileSync(path.join(root, 'data', f)))).filter(d => d.moves);

(async () => {
  await new Promise(r => web.listen(0, '127.0.0.1', r));
  const base = 'http://127.0.0.1:' + web.address().port + '/', file = 'file://' + path.join(root, 'index.html');
  const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium' }).catch(() => chromium.launch());
  const open = async (url, seed, vp) => {
    const ctx = await b.newContext({ viewport: vp || { width: 390, height: 844 }, serviceWorkers: 'block' });
    if (seed) await ctx.addInitScript(j => { if (!sessionStorage.getItem('seeded')) { localStorage.setItem('hunters-journal-v1', j); sessionStorage.setItem('seeded', '1'); } }, JSON.stringify(seed));
    const p = await ctx.newPage(); p.on('pageerror', e => errs.push('PAGEERR ' + e.message));
    await p.goto(url); await p.waitForTimeout(300); return p;
  };
  const S = p => p.evaluate(() => JSON.parse(JSON.stringify(window.__journal.S())));
  const title = p => p.textContent('#mk-h'), next = p => p.locator('[data-mk="next"]'), word = p => next(p).textContent();
  // what a not very patient reader would trip on: small print, small targets, sideways scroll, a foot that is out of reach
  const audit = p => p.evaluate(() => {
    const bad = [], mk = document.querySelector('#mk'), vis = e => { const r = e.getBoundingClientRect(); return r.width && r.height; };
    if (document.documentElement.scrollWidth > innerWidth) bad.push('sideways ' + document.documentElement.scrollWidth);
    const w = document.createTreeWalker(mk, NodeFilter.SHOW_TEXT); while (w.nextNode()) { const e = w.currentNode.parentElement; if (w.currentNode.data.trim() && vis(e) && parseFloat(getComputedStyle(e).fontSize) < 18) bad.push('small text: ' + w.currentNode.data.trim().slice(0, 30)); }
    mk.querySelectorAll('button, input, textarea, summary').forEach(e => { const r = e.getBoundingClientRect(); if (vis(e) && r.height < 47.5) bad.push('small target: ' + (e.textContent || e.id).slice(0, 30) + ' ' + r.height); });
    mk.querySelectorAll('.mkopt, .mkcard, .mkchip, .btn').forEach(e => { if (e.scrollWidth > e.clientWidth + 1) bad.push('cut off: ' + e.textContent.slice(0, 30)); });
    const f = mk.querySelector('[data-mk="next"]').getBoundingClientRect(); if (f.bottom > innerHeight || f.top < 0) bad.push('Next is off the screen');
    return bad;
  });

  // ---- one hunter with each playbook, tapping the first thing offered until Next lights up ----
  await Promise.all(PB.map(async d => {
    const p = await open(file), bad = [], seen = []; let n = 0, tall = 0;
    if (await title(p) !== 'Welcome, hunter') bad.push('no welcome');
    await next(p).click();
    while (n++ < 40) {
      const t = await title(p); seen.push(t); bad.push(...(await audit(p)).map(x => t + ': ' + x));
      tall = Math.max(tall, await p.evaluate(() => document.documentElement.scrollHeight));
      if (await word(p) === 'Start playing') break;
      if (/Who do you want/.test(t)) { if (!await next(p).isDisabled()) bad.push('playbook not required'); await p.locator('.mkcard', { hasText: d.name }).first().click(); }
      else if (/their name/.test(t)) { if (!await next(p).isDisabled()) bad.push('name not required'); await p.fill('#w-name', 'Test ' + d.id); }
      else if (await p.locator('.mkopt, .mkcard').count()) { let k = 0; const c = await p.locator('.mkopt, .mkcard').count(); do { await p.locator('.mkopt, .mkcard').nth(k++).click(); } while (k < c && (await next(p).isDisabled() || (await word(p)) === 'Skip')); }
      else if (/look like/.test(t)) for (const l of d.look) await p.locator('[data-mklook="' + l.title + '"]').first().click();
      else if (await p.locator('.mkin').count()) await p.locator('.mkin').first().fill('Something');
      if (await next(p).isDisabled()) { bad.push('stuck on ' + t); break; }
      bad.push(...(await audit(p)).map(x => t + ' (picked): ' + x));
      await next(p).click();
    }
    const s = await S(p), st = s.sheet.pbs[d.name];
    check(d.name + ': can be made from start to finish, easy to read all the way', !bad.length && /is ready/.test(seen[seen.length - 1]), bad.slice(0, 5).join(' | ') || seen.length + ' screens, tallest ' + tall);
    const weapons = d.gear.reduce((a, g) => a + (g.auto ? g.items.length : g.kind === 'builder' ? 1 : g.optional ? 1 : Math.max(1, Array.isArray(g.pick) ? g.pick[0] : g.pick)), 0);
    check(d.name + ': the picks are on the sheet', s.sheet.name === 'Test ' + d.id && s.sheet.playbook === d.name && st.rating === 0 && JSON.stringify(s.sheet.stats) === JSON.stringify(d.ratings[0]) && Object.keys(st.moves).length === d.moves.pick && Object.keys(st.look).length === d.look.length && s.sheet.inventory.length === weapons,
      JSON.stringify([st.rating, Object.keys(st.moves).length, s.sheet.inventory.length, weapons]));
    await next(p).click(); await p.waitForTimeout(100);
    check(d.name + ': and then you can play', await p.isVisible('#hv-play') && !await p.isVisible('#mk') && (await S(p)).sheet.making === 0);
    await p.reload(); await p.waitForTimeout(300); check(d.name + ': a reload opens the journal, not the creator', await p.isVisible('.wrap') && !await p.isVisible('#mk'));
    await p.context().close();
  }));

  // ---- leaving and coming back ----
  let p = await open(file); await next(p).click();
  check('Next says what is missing', await word(p) === 'Pick one'); 
  await p.locator('.mkcard', { hasText: 'The Wronged' }).click(); await next(p).click(); await p.fill('#w-name', 'Mara'); await p.keyboard.press('Enter');
  check('Enter in the name goes on', /look like/.test(await title(p)));
  check('an optional question can be skipped', await word(p) === 'Skip');
  await p.goBack(); check('the phone\'s Back goes to the question before', /their name/.test(await title(p)) && await p.inputValue('#w-name') === 'Mara');
  await next(p).click(); await p.locator('[data-mk="back"]').click(); await p.waitForTimeout(100); check('and so does the Back button', /their name/.test(await title(p)));
  await next(p).click(); await p.waitForTimeout(700); await p.reload(); await p.waitForTimeout(300); check('a reload partway comes back to the same question', /look like/.test(await title(p)), await title(p));
  await next(p).click(); await p.locator('.mkcard').nth(1).click(); check('ratings: the numbers follow the row', (await S(p)).sheet.stats.sharp === 1);
  await p.locator('.mkcard').nth(3).click(); check('ratings: a new pick takes the old one\'s place', await p.locator('.mkcard[aria-pressed="true"]').count() === 1 && (await S(p)).sheet.stats.weird === 2);
  await p.click('[data-mk="later"]'); await p.waitForTimeout(700);
  check('Finish later shows the Build list, with what still needs an answer', await p.isVisible('#bldgo') && /Carry on/.test(await p.textContent('#bldgo')) && await p.locator('.bldv.need').count() === 3, await p.locator('.bldv.need').count());
  await p.screenshot({ path: path.join(__dirname, 'out', 'build-list.png'), fullPage: true });
  await p.reload(); await p.waitForTimeout(300); check('put off means put off: it does not open by itself again', !await p.isVisible('#mk') && await p.isVisible('#bldgo'));
  await p.click('#bldgo'); check('Carry on goes back to the same question', /good at/.test(await title(p)), await title(p));

  // ---- the limit, and changing the playbook ----
  while (!/special move/.test(await title(p))) await next(p).click();
  for (const i of [0, 1, 2]) await p.locator('.mkopt').nth(i).click();
  check('moves: a third pick is turned down, and it says why', await p.locator('.mkopt[aria-pressed="true"]').count() === 2 && /remove it first/.test(await p.textContent('#mk-msg')));
  await p.click('[data-mk="later"]'); await p.click('[data-bld="playbook"]');
  check('Build opens one question on its own', await word(p) === 'Done' && await p.locator('[data-mk="back"]').count() === 0);
  await p.locator('.mkcard', { hasText: 'The Flake' }).click(); await next(p).click();
  check('a new playbook goes on to its questions', /their name/.test(await title(p)) && /of \d+/.test(await p.textContent('.mktop')));
  await p.click('[data-mk="later"]'); await p.click('[data-bld="playbook"]'); await p.locator('.mkcard', { hasText: 'The Wronged' }).click(); check('going back brings the old answers back', Object.keys((await S(p)).sheet.pbs['The Wronged'].moves).length === 2 && (await S(p)).sheet.stats.weird === 2);
  await p.context().close();

  // ---- The Crooked's skill perk ----
  p = await open(file, { hv: 'build', sheet: { name: 'Vic', playbook: 'The Crooked', stats: { charm: 0, cool: 0, sharp: 0, tough: 0, weird: 0 } } });
  check('a hunter from before is left alone', !await p.isVisible('#mk'));
  await p.click('[data-bld="ratings"]'); await p.locator('.mkcard').first().click(); const was = (await S(p)).sheet.stats; await next(p).click(); await p.click('[data-bld="moves"]');
  await p.locator('.mkopt', { hasText: 'Deal With the Devil' }).or(p.locator('.mkopt', { hasText: 'Deal with the Devil' })).first().click();
  await p.click('[data-mkskill="charm"]'); await p.click('[data-mkskill="weird"]'); await p.click('[data-mkskill="cool"]'); let now = (await S(p)).sheet.stats;
  check('skill: two ratings go up by one, and no more', now.charm === was.charm + 1 && now.weird === was.weird + 1 && now.cool === was.cool, JSON.stringify(now));
  await p.locator('.mkopt[aria-pressed="true"]').first().click(); now = (await S(p)).sheet.stats; check('skill: put the move back and they come down again', JSON.stringify(now) === JSON.stringify(was));
  await p.context().close();

  // ---- a levelled hunter, and a second one ----
  p = await open(file, { hv: 'build', sheet: { name: 'Old Hand', playbook: 'The Wronged', level: 2, stats: { charm: 3, cool: 1, sharp: 1, tough: 2, weird: 0 }, pbs: { 'The Wronged': { rating: 0, look: { Eyes: 'one glass eye' }, moves: {}, gear: {}, build: {}, extras: {} } } } });
  await p.click('[data-bld="ratings"]'); check('ratings are locked after a level-up', await p.locator('.mkcard:disabled').count() === 5 && await word(p) === 'Done'); await next(p).click();
  await p.click('[data-bld="look"]'); check('a look written in an older version is still there', await p.locator('.mkchip[aria-pressed="true"]').textContent() === 'one glass eye'); await next(p).click();
  await p.click('#hn-list'); await p.click('#hndlg [data-hn="new"]'); check('New hunter opens the creator', /Who do you want/.test(await title(p)) && (await S(p)).bench.length === 1);
  await p.context().close();

  // ---- which addresses greet a newcomer with the log in page ----
  for (const h of ['', '#hunter', '#create', '#play']) { p = await open(base + h); check('a newcomer at "' + h + '" sees the log in page first', await p.isVisible('#acc-in') && !await p.isVisible('#mk')); if (h !== '#play') await p.context().close(); }
  await p.click('#acc-x'); check('and goes to the creator without an account', await title(p) === 'Welcome, hunter');
  await p.click('[data-mk="later"]'); check('Skip for now shows the journal', await p.isVisible('#bldgo') && await p.isVisible('.tabs')); await p.context().close();

  // ---- light, and a wide screen ----
  p = await open(file, { settings: { theme: 'light' } }, { width: 1300, height: 850 }); await next(p).click(); await p.locator('.mkcard').nth(1).click(); await p.screenshot({ path: path.join(__dirname, 'out', 'create-light.png') }); check('a wide screen reads well too', !(await audit(p)).length); await p.context().close();

  console.log(results.map(r => r.join(' | ')).join('\n'));
  const fails = results.filter(r => r[0] === 'FAIL').length;
  console.log('\nTOTAL', results.length, 'FAIL', fails); console.log('ERRORS', errs);
  await b.close(); web.close();
  process.exit(fails || errs.length ? 1 : 0);
})().catch(e => { console.log(results.map(r => r.join(' | ')).join('\n')); console.log('CRASH', e.message.split('\n').slice(0, 8).join('\n')); console.log('ERRORS', errs); process.exit(1); });

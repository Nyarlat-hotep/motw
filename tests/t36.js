// Play, level-ups, the hunters menu, the Sheet's gear list, the Keeper's page and the credits, as redone on 2026-12-30 for players on computers.
const path = require('path'), fs = require('fs'); const { chromium } = require('playwright');
const URL0 = 'file://' + path.join(__dirname, '..', 'index.html'), OUT = path.join(__dirname, 'out'); fs.mkdirSync(OUT, { recursive: true });
let n = 0, bad = 0; const errs = [];
const ok = (t, v, d) => { n++; if (!v) { bad++; console.log('FAIL ' + t + (d === undefined ? '' : ' :: ' + JSON.stringify(d))); } };
(async () => {
  const b = await chromium.launch();
  async function open(w, h, set, pb) {
    const ctx = await b.newContext({ viewport: { width: w, height: h }, reducedMotion: 'reduce' });
    await ctx.addInitScript(() => { const q = window.__dice = window.__dice || []; const real = crypto.getRandomValues.bind(crypto); crypto.getRandomValues = (a) => { if (a.length === 1 && a instanceof Uint8Array && q.length) { a[0] = q.shift() - 1; return a; } return real(a); }; });
    const p = await ctx.newPage(); p.setDefaultTimeout(5000); p.on('pageerror', (e) => errs.push(e.message));
    await p.goto(URL0 + '#guide'); await p.evaluate(([f, name]) => { const S = window.__journal.S(); S.sheet.name = 'Lev Petrenko'; S.sheet.playbook = name; S.sheet.stats = { charm: 0, cool: 1, sharp: -1, tough: 2, weird: 1 }; Object.assign(S.sheet, f); S.hv = 'play'; localStorage.setItem('hunters-journal-v1', JSON.stringify(S)); }, [set || {}, pb || 'The Wronged']);
    await p.goto('about:blank'); await p.goto(URL0 + '#hunter'); await p.waitForTimeout(400); return p;
  }
  const S = (p) => p.evaluate(() => JSON.parse(JSON.stringify(window.__journal.S())));
  const seen = (p, q) => p.evaluate((q) => { const r = document.querySelector(q).getBoundingClientRect(); return r.width > 0 && r.top >= 0 && r.bottom <= innerHeight && getComputedStyle(document.querySelector(q)).visibility === 'visible'; }, q);
  const roll = async (p, a, c) => { await p.evaluate((d) => window.__dice.push(...d), [a, c]); await p.click('#roll'); await p.waitForTimeout(150); };
  const over = (p) => p.evaluate(() => document.documentElement.scrollWidth - innerWidth);

  async function computer() {
    const p = await open(1366, 768);
    ok('computer: moves, Roll and the dice are on the first screen', await seen(p, '[data-pmove="magic"]') && await seen(p, '#roll') && await seen(p, '#tray'));
    await p.click('[data-pmove="inv"]'); ok('picking a move says what it is beside it', /Investigate a Mystery/.test(await p.textContent('#play-sel')) && await seen(p, '#play-h'));
    await p.evaluate(() => scrollTo(0, 900)); await p.waitForTimeout(100); ok('Roll stays in view further down', await seen(p, '#roll')); await p.evaluate(() => scrollTo(0, 0));
    ok('bonuses are folded away', !await p.locator('[data-padj="forward"]').first().isVisible());
    await p.click('#pl-opts summary'); await p.waitForTimeout(300); await p.click('[data-padj="forward"][data-d="1"]');
    ok('a bonus shows in the roll, the fold stays open and the button keeps the focus', /this roll \+1/.test(await p.textContent('#play-sel')) && await p.locator('[data-padj="forward"]').first().isVisible() && await p.evaluate(() => document.activeElement.dataset.padj === 'forward'));
    await roll(p, 1, 2); let s = await S(p);
    ok('a miss adds its XP', s.sheet.xp === 1 && /1 XP added/.test(await p.textContent('#result')) && !/Mark XP/.test(await p.textContent('#result')), s.sheet.xp);
    ok('the result says the total', await p.textContent('#result .tn') === '3'); ok('the bonus is used up', s.roller.forward === 0);
    await p.click('#unxp'); ok('Undo takes it back', (await S(p)).sheet.xp === 0); await p.click('#markxp'); ok('and it can be put back', (await S(p)).sheet.xp === 1);
    await p.click('#spendluck'); s = await S(p); ok('spending Luck on a miss gives the XP back', s.sheet.xp === 0 && s.sheet.luck === 6, [s.sheet.xp, s.sheet.luck]);
    await p.waitForTimeout(1300); ok('and the 12 is shown', await seen(p, '#restoast') && await p.textContent('#result .tn') === '12'); await p.click('#res-x'); await roll(p, 6, 6); ok('a hit adds no XP', (await S(p)).sheet.xp === 0); await p.click('#res-x');
    await p.evaluate(() => { window.__journal.S().sheet.xp = 4; }); await roll(p, 1, 1); await p.click('#reslevel'); ok('the fifth XP offers the level-up from the result', await p.locator('#lvldlg').isVisible());
    /* another move from my own playbook */
    const txt = await p.locator('#lvlup [data-lvl]').allTextContents(); ok('no improvement is listed twice', new Set(txt).size === txt.length, txt);
    await p.locator('[data-lvl]', { hasText: 'Take another Wronged move' }).click(); ok('it asks which move before the level counts', (await S(p)).sheet.level === 0 && await p.locator('[data-lvlmv]').count() > 3);
    await p.click('[data-lvlback]'); ok('Back returns to the list', await p.locator('#lvlup [data-lvl]').count() > 5);
    await p.locator('[data-lvl]', { hasText: 'Take another Wronged move' }).click(); const id = await p.locator('[data-lvlmv]').first().getAttribute('data-lvlmv'); await p.click('[data-lvlmv]'); s = await S(p);
    ok('the move is taken with the level', s.sheet.level === 1 && s.sheet.xp === 0 && s.sheet.pbs['The Wronged'].moves[id] === true && /New move/.test(s.sheet.notebook));
    ok('XP already spent on a level cannot be undone', await p.locator('#unxp').count() === 0);
    /* a move from another playbook: one that rolls, then swapped for one that does not */
    await p.evaluate(() => { window.__journal.S().sheet.xp = 4; }); await p.locator('#pl-xp button').nth(4).click(); await p.click('#dolevel');
    await p.locator('[data-lvl]', { hasText: 'another playbook' }).click(); ok('the other eleven playbooks', await p.locator('[data-lvlpb]').count() === 11); await p.click('[data-lvlpb="The Chosen"]'); await p.locator('[data-lvlmv]', { hasText: 'The Big Entrance' }).click();
    ok('it can be rolled on Play', await p.locator('.pmc', { hasText: 'The Big Entrance' }).count() === 1 && (await S(p)).sheet.level === 2);
    await p.waitForTimeout(700); await p.reload(); await p.waitForTimeout(400); ok('and is there after a reload', await p.locator('.pmc', { hasText: 'The Big Entrance' }).count() === 1);
    await p.click('#seg-sheet'); await p.click('[data-pbswap]'); await p.click('[data-lvlpb="The Chosen"]'); await p.locator('[data-lvlmv]', { hasText: 'Devastating' }).click(); await p.click('#seg-play'); s = await S(p);
    ok('it can be swapped, without another level', s.sheet.level === 2 && !/The Big Entrance/.test(await p.textContent('#play-moves')) && /Devastating/.test(await p.textContent('#play-moves')));
    await p.screenshot({ path: path.join(OUT, 't36-play.png'), fullPage: true }); await p.context().close();
  }
  async function hunters() {
    const p = await open(1300, 900);
    ok('the buttons say what they are', (await p.locator('.hicons button:visible').allTextContents()).join('|') === 'Notes|My hunters|End session');
    await p.click('#hn-list'); ok('the menu names who is playing', /Lev Petrenko/.test(await p.textContent('#hbar'))); await p.click('[data-hn="retire"]'); ok('retiring asks first', await p.locator('#retdlg').isVisible()); await p.click('#retdlg-no');
    /* gear */
    await p.click('#seg-sheet'); await p.click('#invadd-open'); await p.fill('#newname', 'Crowbar'); await p.click('#invdlg-add');
    ok('gear is a list, with no boxes until asked', await p.locator('#inv .itrow').count() === 1 && await p.locator('#inv input[type="text"]').count() === 0);
    await p.click('[data-ied]'); await p.fill('#inv [data-i="name"]', 'Big crowbar'); await p.fill('#inv [data-i="val"]', '3'); await p.click('[data-ied]'); ok('an edit shows in the list', /Big crowbar.*3 harm/.test(await p.textContent('#inv')), await p.textContent('#inv'));
    await p.check('#inv [data-i="eq"]'); ok('equipped from the list', (await S(p)).sheet.inventory[0].eq === true);
    await p.click('[data-ied]'); await p.click('[data-rm]'); ok('removed', (await S(p)).sheet.inventory.length === 0); await p.click('#undorm'); ok('and undone', (await S(p)).sheet.inventory.length === 1);
    /* the Keeper's page and the credits */
    ok('credits are not under the hunter', !await p.locator('#credits').isVisible()); await p.click('#t-guide'); ok('nor under the Guide', !await p.locator('#credits').isVisible());
    ok('the Guide has no Keeper section', !await p.locator('#k-principles').isVisible()); await p.locator('[data-kgo="keeper"]').click(); ok('the Keeper has a page of its own', await p.locator('#k-principles').isVisible() && /#keeper$/.test(p.url()) && !await p.locator('#p-guide').isVisible());
    await p.click('[data-gto="k-building-threats"]'); await p.waitForTimeout(300); ok('its tags jump', await p.evaluate(() => { const t = document.querySelector('#k-building-threats').getBoundingClientRect().top; return t > 0 && t < 400; }));
    await p.reload(); await p.waitForTimeout(300); ok('and it can be bookmarked', await p.locator('#k-principles').isVisible()); await p.locator('[data-kgo="guide"]').click(); ok('and back', await p.locator('#p-guide').isVisible());
    await p.click('#t-settings'); ok('the credits are on Settings', await p.locator('#credits a[href*="game-icons"]').isVisible()); await p.context().close();
  }
  async function phone() {
    const p = await open(390, 844);
    ok('phone: the roll panel is out of the way', !await seen(p, '#roll')); await p.click('[data-pmove="act"]'); await p.waitForTimeout(100); ok('phone: a move opens it, with Roll on screen', await seen(p, '#roll') && await seen(p, '#play-h'));
    ok('phone: no sideways scroll', await over(p) <= 0, await over(p)); await roll(p, 6, 5); await p.keyboard.press('Escape'); ok('phone: Escape closes the result first', await seen(p, '#roll')); await p.keyboard.press('Escape'); ok('then the panel', !await seen(p, '#roll'));
    await p.click('[data-pmove="act"]'); await p.click('#rollback', { position: { x: 20, y: 90 } }); ok('phone: a tap outside closes it', !await seen(p, '#roll'));
    const small = await p.evaluate(() => [].filter.call(document.querySelectorAll('#hv-play button, .hvrow button'), (e) => { const r = e.getBoundingClientRect(); return r.width && getComputedStyle(e).visibility === 'visible' && !e.closest('#pl-luck') && (r.height < 38 || r.width < 38); }).map((e) => (e.getAttribute('aria-label') || e.textContent).trim().slice(0, 30)));
    ok('phone: nothing tiny to tap', small.length === 0, small); await p.screenshot({ path: path.join(OUT, 't36-phone.png'), fullPage: true });
    for (const s of ['sheet', 'build']) { await p.click('#seg-' + s); ok('phone: ' + s + ' fits', await over(p) <= 0, await over(p)); } for (const h of ['guide', 'keeper', 'settings']) { await p.goto(URL0 + '#' + h); await p.waitForTimeout(150); ok('phone: ' + h + ' fits', await over(p) <= 0, await over(p)); }
    await p.goto(URL0 + '#hunter'); await p.click('#seg-sheet'); for (const type of ['Weapon', 'Other']) { await p.click('#invadd-open'); await p.fill('#newname', 'Thing ' + type); await p.selectOption('#newtype', type); await p.click('#invdlg-add'); }
    for (const k of [0, 1]) { await p.locator('[data-ied]').nth(k).click(); const out = await p.evaluate(() => { const r = document.querySelector('.itrow.open').getBoundingClientRect(); return [].filter.call(document.querySelectorAll('.itrow.open *'), (e) => e.getBoundingClientRect().right > r.right).map((e) => e.className || e.tagName); }); ok('phone: an open item keeps inside its box', !out.length, out); await p.locator('.itrow.open').screenshot({ path: path.join(OUT, 't36-item' + k + '.png') }); }
    await p.context().close();
  }
  async function tablet() { const p = await open(820, 1180); ok('tablet: a move and Roll together', await seen(p, '#roll') && await seen(p, '[data-pmove="kick"]') && await over(p) <= 0); await p.screenshot({ path: path.join(OUT, 't36-tablet.png') }); await p.context().close(); }
  for (const r of await Promise.allSettled([computer(), hunters(), phone(), tablet()])) if (r.status === 'rejected') { bad++; console.log('CRASH ' + r.reason.message.slice(0, 500)); }
  await b.close(); console.log('TOTAL ' + n + ' FAIL ' + bad); console.log('ERRORS ' + JSON.stringify(errs)); process.exit(bad || errs.length ? 1 : 0);
})();

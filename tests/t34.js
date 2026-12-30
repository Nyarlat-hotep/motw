/* The slimmed-down journal: six ready-made dice pairs, plain numbers where 3D cannot run, saves from before the cut (dice, text boxes, recaps, Tips), Notes and the end of a session. Serves the folder itself. */
const { chromium } = require('playwright'), http = require('http'), fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..'), KEY = 'hunters-journal-v1';
let n = 0, bad = 0;
const ok = (what, pass, got) => { n++; if (!pass) bad++; console.log((pass ? 'PASS' : 'FAIL') + ' | ' + what + ' | ' + (got === undefined ? '' : typeof got === 'string' ? got : JSON.stringify(got))); };
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.png': 'image/png' };
const srv = http.createServer((q, r) => {
  const f = path.join(ROOT, decodeURIComponent(q.url.split('?')[0]).replace(/^\/$/, '/index.html'));
  if (!f.startsWith(ROOT) || !fs.existsSync(f) || !fs.statSync(f).isFile()) { r.writeHead(404); return r.end(); }
  r.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(r);
});
const die = (finish) => ({ body: '#cfd3d8', finish, pip: '#111111', glow: false, sigil: '' });
const old = () => ({
  tab: 'tips', hv: 'page', share: true, rolls: [{ name: 'x' }], settings: { fx: true, sound: false, vol: .2, dice3d: false, ink: 'moss', theme: 'light' },
  dice: { linked: true, a: die('fuel'), b: die('fuel'), tray: 'felt', sets: [{ name: 'Mine', a: die('oil'), b: die('oil'), tray: 'felt' }] },
  session: { started: 5, events: [{ id: 'a', t: 5, kind: 'roll', r: { name: 'Kick', d1: 1, d2: 2 } }] }, night: { k: '1.1', since: 1, end: 0, by: {} },
  cases: [{ id: 'k1', title: 'The Well', date: '2026-10-01', hook: 'A missing boy\nA wet rope', weakness: 'Iron <b>', log: 'We went down.', recap: 'It was dark.', eos: [false, false, false, false], clock: 0 }, { id: 'k0', example: true, title: 'The Hollow Dumpster', log: 'x' }],
  bestiary: [{ id: 'z1', name: 'The Drowned', kind: 'Monster', motiv: 'Devourer', status: 'Tracking', powers: 'Pulls', weak: 'Iron', attack: 3, armor: 1, cap: 9, taken: 4, caseId: 'k1', notes: 'Hates bells' }, { id: 'z0', example: true, name: 'The Alley Thing' }],
  sheet: { name: 'Mara', playbook: 'The Wronged', hid: 'abcdef1', badges: { f1: { n: 2 } }, page: { mark: 'skull' }, moves: 'Level 1: +1 Tough\n\nLevel 2: <img src=x onerror=boom()>', gear: 'Owes Dina a favor', notebook: '<p>First note</p>', harm: 3, luck: 5, xp: 1 },
  bench: [{ id: 'b1', sheet: { name: 'Old Tom', moves: '', gear: 'Buried at the crossroads' }, hold: {}, parked: 1, ended: { how: 'died', note: '', date: '2026-01-01' } }]
});
(async () => {
  await new Promise((r) => srv.listen(0, r));
  const url = 'http://127.0.0.1:' + srv.address().port + '/';
  const gl = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const flat = await chromium.launch({ args: ['--disable-gpu', '--disable-3d-apis'] });
  const errs = [];
  async function open(b, save, hash, size) {
    const c = await b.newContext({ viewport: size || { width: 1300, height: 900 }, acceptDownloads: true }), p = await c.newPage();
    p.on('pageerror', (e) => errs.push(e.message)); p.on('dialog', (d) => { errs.push('dialog'); d.dismiss(); });
    await p.addInitScript(([k, s]) => {
      if (s && !localStorage.getItem(k)) localStorage.setItem(k, s);
      window.__dice = []; const real = crypto.getRandomValues.bind(crypto);   // queue faces on window.__dice
      crypto.getRandomValues = (a) => { if (a.length === 1 && a instanceof Uint8Array && window.__dice.length) { a[0] = window.__dice.shift() - 1; return a; } return real(a); };
    }, [KEY, save ? JSON.stringify(save) : '']);
    await p.goto(url + (hash || '#play')); return p;
  }
  const st = (p) => p.evaluate(() => JSON.parse(JSON.stringify(window.__journal.S())));
  const roll = async (p, a, b) => { await p.evaluate(([x, y]) => { window.__dice = [x, y]; }, [a, b]); await p.click('#roll'); await p.waitForFunction(() => !document.querySelector('#tray').classList.contains('rolling') && document.querySelector('#restoast').classList.contains('on'), null, { timeout: 8000 }); };

  async function saves() {
    const p = await open(flat, old(), '');
    let S = await st(p), nb = S.sheet.notebook;
    ok('home-made fuel dice become Last Tank', S.dice === 'tank', S.dice);
    ok('the old text boxes are in Notes, after what was there', /^<p>First note<\/p><h3>Level-up picks<\/h3><p>Level 1: \+1 Tough<\/p><p>Level 2: .*<\/p><h3>Other notes<\/h3><p>Owes Dina a favor<\/p>/.test(nb), nb);
    ok('what was typed is only ever text', !/<img/.test(nb));
    ok('a spare hunter keeps theirs too', S.bench[0].sheet.notebook === '<h3>Other notes</h3><p>Buried at the crossroads</p>', S.bench[0].sheet.notebook);
const tail = nb.slice(nb.indexOf('<h3>Case: '));
    ok('case files and the bestiary are in Notes too, word for word', tail === '<h3>Case: The Well</h3><p><b>Date:</b> 2026-10-01</p><p><b>Hook and clues:</b> A missing boy</p><p>A wet rope</p><p><b>Weakness:</b> Iron &lt;b&gt;</p><p><b>What happened:</b> We went down.</p><p><b>Previously on:</b> It was dark.</p><h3>Monster: The Drowned</h3><p><b>Type:</b> Devourer</p><p><b>Status:</b> Tracking</p><p><b>Case:</b> The Well</p><p><b>Powers:</b> Pulls</p><p><b>Weakness:</b> Iron</p><p><b>In a fight:</b> 3 harm, 1 armor, 4 of 9 harm taken</p><p><b>Notes:</b> Hates bells</p>', tail);
    ok('the untouched examples are left behind', !/Hollow Dumpster|Alley Thing/.test(nb));
    ok('harm, Luck and XP are as they were', S.sheet.harm === 3 && S.sheet.luck === 5 && S.sheet.xp === 1);
    ok('light stays light', await p.evaluate(() => document.documentElement.dataset.theme) === 'light');
    ok('nothing left of what was cut', !['share', 'rolls', 'session', 'night', 'hoseen', 'prev', 'cases', 'bestiary'].some((k) => k in S) && !['badges', 'page', 'hid', 'pins', 'moves', 'gear'].some((k) => k in S.sheet) && Object.keys(S.settings).join() === 'fx,sound,theme', Object.keys(S.settings));
    await p.click('#seg-play'); await p.waitForTimeout(700); await p.reload(); await p.waitForTimeout(300);
    ok('opening it again adds nothing twice', (await st(p)).sheet.notebook === nb);
    for (const [f, want] of [['bone', 'bone'], ['wood', 'bone'], ['chrome', 'rig'], ['metal', 'rig'], ['magma', 'core'], ['gem', 'halo'], ['resin', 'blood'], ['constructor', 'bone']]) {
      const q = await open(flat, { dice: { a: die(f) } }), got = (await st(q)).dice; await q.context().close();
      if (got !== want) ok(f + ' dice', false, got);
    }
    ok('every old finish was tried', true);
    await p.context().close();
    const t = await open(flat, {}, '#tips');
    await t.waitForFunction(() => { const r = document.querySelector('#g-tips').getBoundingClientRect(); return r.height && Math.abs(r.top) < 260; }, null, { timeout: 5000 }).catch(() => {});
    ok('a link to Tips opens the Guide at Tips', await t.evaluate(() => { const r = document.querySelector('#g-tips').getBoundingClientRect(); return r.height > 0 && Math.abs(r.top) < 260; }));
    ok('the tips are there', await t.locator('#tipgrid .tip').count() > 3 && await t.locator('#q-inv li').count() > 3);
    await t.context().close();
  }
  async function backup() {
    const p = await open(flat, {}, '#settings');
    await p.setInputFiles('#rs-file', { name: 'b.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ app: 'hunters-journal', v: 1, journal: old() })) });
    await p.click('#rs-go'); const S = await st(p);
    ok('an old backup restores with its notes and dice', S.dice === 'tank' && /Owes Dina/.test(S.sheet.notebook) && S.sheet.name === 'Mara', S.dice);
    await p.click('#t-settings'); const [d] = await Promise.all([p.waitForEvent('download'), p.click('#bk-save')]);
    const j = JSON.parse(fs.readFileSync(await d.path(), 'utf8'));
    ok('a backup downloads', j.app === 'hunters-journal' && j.journal.sheet.name === 'Mara');
    await p.context().close();
  }
  async function numbers() {
    const p = await open(flat, { sheet: { name: 'Mara', playbook: 'The Wronged', stats: { charm: 0, cool: 0, sharp: 0, tough: 0, weird: 0 } } });
    await p.waitForFunction(() => window.__d3.state === 'off', null, { timeout: 15000 });
    await roll(p, 5, 4);
    ok('without 3D the numbers show', await p.locator('#dice .slot b').first().isVisible() && (await p.locator('#dice').innerText()).replace(/\s+/g, '') === '54', await p.locator('#dice').innerText());
    ok('and Settings says why', /plain numbers/.test(await p.locator('#d3msg').textContent()));
    await p.screenshot({ path: path.join(ROOT, 'tests/out/slim-numbers.png') });
    await p.click('#res-x'); await p.click('[data-pmove="inv"]'); await roll(p, 3, 4);
    await p.click('#restoast [data-ask]'); await p.click('#spendluck'); let S = await st(p);
    ok('Luck after an Investigate: a 12, one less Luck, and the question asked still counts', S.sheet.luck === 6 && S.hold.n === 1 && S.hold.asked.length === 1, S.hold);
    await p.click('#res-x').catch(() => {}); await roll(p, 1, 1); await p.click('#markxp');
    ok('a miss marks XP', (await st(p)).sheet.xp === 1);
    /* level up: the pick is written in Notes */
    await p.evaluate(() => { const s = window.__journal.S(); s.sheet.xp = 5; window.__journal.levelDone('+1 Tough, max +3', null); }); S = await st(p);
    ok('a level-up is written in Notes', S.sheet.level === 1 && S.sheet.notebook === '<p>Level 1: +1 Tough, max +3</p>', S.sheet.notebook);
    /* the end of the session */
    await p.evaluate(() => { const s = window.__journal.S(); s.sheet.harm = 2; s.roller.ongoing = 1; });
    const was = S.sheet.notebook, tick = async (n) => { for (let i = 0; i < n; i++) await p.check('[data-riteos="' + i + '"]'); };
    await p.click('#hn-end'); ok('ending the session: no yes, no XP to add', await p.locator('[data-rit="add"]').isDisabled());
    await tick(1); ok('one yes is 1 XP', await p.textContent('[data-rit="add"]') === 'Add 1 XP');
    await tick(3); ok('three are 2, and the ticks stay', await p.textContent('[data-rit="add"]') === 'Add 2 XP' && await p.locator('.eos :checked').count() === 3);
    await p.click('[data-rit="close"]'); ok('Cancel adds nothing', (await st(p)).sheet.xp === 0 && await p.locator('.ritual').count() === 0);
    await p.click('#hn-end'); await tick(3); await p.click('[data-rit="add"]'); S = await st(p);
    ok('the button adds the XP and touches nothing else', S.sheet.xp === 2 && S.sheet.harm === 2 && S.roller.ongoing === 1 && S.sheet.notebook === was, S.sheet);
    ok('and says so', /You have 2 XP\. You level up at 5\./.test(await p.textContent('.ritual')));
    await p.click('[data-rit="close"]'); await p.click('#hn-end'); ok('the same night there is no second helping', await p.locator('[data-rit="add"]').count() === 0);
    await p.evaluate(() => { window.__journal.S().sheet.xpAt -= 13 * 36e5; }); await p.click('[data-rit="close"]'); await p.click('#hn-end'); await tick(1); await p.click('[data-rit="add"]'); S = await st(p);
    ok('the next session counts again', S.sheet.xp === 3, S.sheet.xp);
    await p.context().close();
  }
  async function dice3d() {
    const p = await open(gl, { dice: 'nonsense' }, '#play');
    await p.waitForFunction(() => window.__d3.state === 'on' && window.__d3.dice.length === 2, null, { timeout: 30000 });
    ok('3D is on without asking, and an unknown pair is the first', await p.evaluate(() => window.__d3.dice[0].die.id) === 'bone');
    ok('the numbers are out of sight', !(await p.locator('#dice .slot b').first().isVisible()));
    await roll(p, 6, 3);
    ok('the dice land on what was rolled', await p.evaluate(() => window.__d3.dice.map((d) => d.val).join()) === '6,3' && /9/.test(await p.locator('#sum').innerText()));
    await p.click('#res-x'); await p.click('#dp-goedit');
    ok('six pairs to pick from', await p.locator('[data-dice]').count() === 6);
    ok('each with its picture', await p.evaluate(() => Promise.all([...document.querySelectorAll('.dpic')].map((e) => new Promise((r) => { const i = new Image(); i.onload = () => r(true); i.onerror = () => r(false); i.src = getComputedStyle(e).backgroundImage.slice(5, -2); }))).then((l) => l.every(Boolean))));
    const seen = [];
    for (const id of ['tank', 'rig', 'core', 'halo', 'blood']) {
      await p.click('#t-settings'); await p.click('[data-dice="' + id + '"]'); await p.click('#t-hunter');
      seen.push(await p.evaluate((i) => new Promise((r) => setTimeout(() => r(window.__d3.dice.length === 2 && window.__d3.dice[0].die.id === i && window.__d3.dice[0].g.children.length > 0), 400)), id));
    }
    ok('each pair builds in 3D', seen.every(Boolean), seen); ok('the pick is kept', (await st(p)).dice === 'blood');
    await p.context().close();
  }
  async function sounds() {
    const p = await open(flat, { dice: 'rig' }, '#settings');
    await p.evaluate(() => { window.__starts = 0; ['OscillatorNode', 'AudioBufferSourceNode'].forEach((k) => { const f = window[k].prototype.start; window[k].prototype.start = function () { window.__starts++; return f.apply(this, arguments); }; }); });
    await p.click('[data-dice="halo"]'); ok('sound is off until it is turned on', await p.evaluate(() => window.__starts) === 0);
    await p.check('#set-snd'); await p.waitForTimeout(700); const a = await p.evaluate(() => window.__starts); ok('turning it on plays a die', a > 0, a);
    for (const id of ['bone', 'tank', 'rig', 'core', 'halo', 'blood']) { const was = await p.evaluate(() => window.__starts); await p.click('[data-dice="' + id + '"]'); if (await p.evaluate(() => window.__starts) <= was) ok(id + ' makes a sound', false); }
    ok('the glass recordings load for the clear dice', await p.waitForFunction(() => window.__snd.dicehit_glass && window.__snd.dicehit_glass.ready, null, { timeout: 5000 }).then(() => true, () => false));
    const was = await p.evaluate(() => window.__starts); await p.click('#t-hunter'); await p.click('#seg-play'); await roll(p, 6, 5); ok('a roll is heard', await p.evaluate(() => window.__starts) > was + 8);
    await p.context().close();
  }
  async function phone() {
    const p = await open(flat, { sheet: { name: 'Mara' } }, '#play', { width: 390, height: 844 }), wide = [];
    for (const t of ['settings', 'guide', 'hunter']) { await p.evaluate((x) => document.querySelector('#t-' + x).click(), t); if (await p.evaluate(() => document.documentElement.scrollWidth > innerWidth)) wide.push(t); }
    ok('no sideways scroll on a phone', !wide.length, wide);
    ok('two tabs and Settings', await p.locator('.tabrow [role=tab]').count() === 2);
    for (const h of ['bestiary', 'notes']) { const q = await open(flat, { tab: h, sheet: { name: 'Mara' } }, '#' + h); if (!(await q.isVisible('#p-hunter'))) ok('an old link to ' + h + ' opens Hunter', false); await q.context().close(); }
    await p.context().close();
  }
  await Promise.all([saves, backup, numbers, dice3d, sounds, phone].map((f) => f().catch((e) => ok(f.name + ' ran to the end', false, e.message.split('\n').slice(0, 3).join(' ')))));
  ok('no page errors', !errs.length, errs);
  await gl.close(); await flat.close(); srv.close();
  console.log('TOTAL ' + n + ' FAIL ' + bad); process.exit(bad ? 1 : 0);
})();

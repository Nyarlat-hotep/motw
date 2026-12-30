// The player's account: sign-in, syncing and the choice between two copies, against a stand-in for Supabase (nothing here reaches the real one).
// The privacy rules themselves live in the database: see supabase/journals.sql.
const fs = require('fs'), path = require('path'), http = require('http'), crypto = require('crypto');
fs.mkdirSync(path.join(__dirname, 'out'), { recursive: true });
const { chromium } = require('playwright');
const root = path.join(__dirname, '..');
const results = [], errs = [];
const check = (name, ok, extra) => results.push([ok ? 'PASS' : 'FAIL', name, extra === undefined ? '' : String(extra)]);
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.webmanifest': 'application/json' };
const web = http.createServer((q, r) => {
  let f = decodeURIComponent(q.url.split('?')[0]); if (f === '/') f = '/index.html';
  const p = path.join(root, f);
  if (!p.startsWith(root) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) { r.writeHead(404); return r.end(); }
  r.writeHead(200, { 'content-type': MIME[path.extname(p)] || 'application/octet-stream' }); fs.createReadStream(p).pipe(r);
});

// ---- the stand-in: accounts, one-use codes and tokens, and one versioned row a player ----
const db = {}, codes = {}, tokens = {}, refresh = {}, log = [];
let down = false, n = 0, loseAnswer = false, nextUser = 'ann', deny = false;
// jsonb does not keep the order of keys, so neither does this
const shuffle = v => Array.isArray(v) ? v.map(shuffle) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort((a, b) => a.length - b.length || (a < b ? -1 : 1)).map(k => [k, shuffle(v[k])])) : v;
const session = u => { const t = 'tok' + (++n), r = 'ref' + n; tokens[t] = u; refresh[r] = u; return { access_token: t, refresh_token: r, expires_in: 3600, user: { id: 'id-' + u, user_metadata: { full_name: u === 'eve' ? '<img src=x onerror=window.__pwn=1>' : u } } }; };
async function supa(route) {
  const q = route.request(), u = new URL(q.url()), h = q.headers();
  const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
  const send = (status, body) => route.fulfill({ status, headers: Object.assign({ 'content-type': 'application/json' }, cors), body: JSON.stringify(body) });
  if (down) return route.abort();
  if (q.method() === 'OPTIONS') return send(200, {});
  if (u.pathname === '/auth/v1/authorize') {
    const back = u.searchParams.get('redirect_to');
    if (deny) return route.fulfill({ status: 302, headers: { location: back + '?error=access_denied&error_description=%3Cimg%20src%3Dx%3E' } });
    const c = 'code' + (++n); codes[c] = { u: nextUser, ch: u.searchParams.get('code_challenge') };
    return route.fulfill({ status: 302, headers: { location: back + '?code=' + c } });
  }
  if (u.pathname === '/auth/v1/token') {
    const b = JSON.parse(q.postData());
    if (u.searchParams.get('grant_type') === 'pkce') {
      const c = codes[b.auth_code]; delete codes[b.auth_code];
      return c && crypto.createHash('sha256').update(b.code_verifier).digest('base64url') === c.ch ? send(200, session(c.u)) : send(400, {});
    }
    const w = refresh[b.refresh_token]; delete refresh[b.refresh_token]; log.push('REFRESH');
    return w ? send(200, session(w)) : send(400, {});
  }
  if (u.pathname === '/auth/v1/logout') { delete tokens[(h.authorization || '').slice(7)]; return route.fulfill({ status: 204, headers: cors }); }
  const who = tokens[(h.authorization || '').slice(7)]; if (!who) return send(401, {});
  const row = db[who], m = q.method(), sel = (u.searchParams.get('select') || '').split(',');
  const out = r => send(200, r ? [Object.fromEntries(sel.map(k => [k, r[k]]))] : []);
  log.push(m + ' ' + who);
  if (m === 'GET') return out(row);
  const data = shuffle(JSON.parse(q.postData()).data), now = new Date().toISOString();
  if (m === 'POST') { if (row) return send(409, {}); db[who] = { data, rev: 1, updated_at: now }; return out(db[who]); }
  if (!row || 'eq.' + row.rev !== u.searchParams.get('rev')) return out(null);
  db[who] = { data, rev: row.rev + 1, updated_at: now };
  if (loseAnswer) { loseAnswer = false; return route.abort(); }
  return out(db[who]);
}

(async () => {
  await new Promise(r => web.listen(0, '127.0.0.1', r));
  const URL0 = 'http://127.0.0.1:' + web.address().port + '/';
  const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium' }).catch(() => chromium.launch());
  const first = [];
  const device = async (vp) => {
    const ctx = await b.newContext({ viewport: vp || { width: 1100, height: 900 }, colorScheme: 'dark', serviceWorkers: 'block' });
    await ctx.route('https://hxdljberlzflbzmbjbwu.supabase.co/**', supa);
    const p = await ctx.newPage();
    p.on('pageerror', e => errs.push('PAGEERR ' + e.message));
    await p.goto(URL0); await p.waitForTimeout(400);
    if (!first.length) first.push(await p.isVisible('#acc-in') && !await p.isVisible('.wrap'));
    await p.click('#acc-x'); if (first.length === 1) { await p.goto(URL0); await p.waitForTimeout(300); first.push(await p.isVisible('#mk-h')); }
    await leave(p); return p;
  };
  const leave = async p => { if (await p.isVisible('#mk-h')) await p.click('[data-mk="later"]'); };   // with no hunter, the character creator is in front of the journal
  const st = p => p.evaluate(() => window.__journal.acct.st);
  const until = (p, s) => p.waitForFunction(x => window.__journal.acct.st === x, s, { timeout: 8000 }).catch(() => {});
  const signIn = async (p, who) => { nextUser = who; await leave(p); if (!await p.isVisible('#acc-in')) await p.click('#logout'); await p.click('#acc-in'); await p.waitForURL(URL0 + '**'); await p.waitForFunction(() => window.__journal && ['ok', 'ask'].includes(window.__journal.acct.st), null, { timeout: 8000 }).catch(() => {}); };
  const name = (p, v) => p.evaluate(x => { window.__journal.S().sheet.name = x; window.__journal.scheduleSave(); }, v);
  const get = p => p.evaluate(() => window.__journal.S().sheet.name);
  const saved = async (who, v) => { for (let i = 0; i < 50; i++) { if (db[who] && db[who].data.sheet.name === v) return true; await new Promise(r => setTimeout(r, 100)); } return false; };
  const focus = p => p.evaluate(() => window.__journal.accSync());

  // ---- signed out: no talking to any server ----
  const a = await device();
  check('someone new starts on the log in page', first[0]);
  check('but not again once they have passed it by', first[1]);
  const g = await (await b.newContext()).newPage(); await g.goto(URL0 + '#guide'); await g.waitForTimeout(300); check('a link to a tab still opens that tab', await g.isVisible('#p-guide')); await g.context().close();
  check('signed out, nothing is sent', log.length === 0);
  await name(a, 'Mabel'); await a.waitForTimeout(700);
  await a.hover('#logout'); await a.waitForTimeout(600); await a.screenshot({ path: path.join(__dirname, 'out', 'acct-tip-in.png'), clip: { x: 800, y: 0, width: 300, height: 110 } });
  await a.click('#logout');
  check('the log in button opens the log in page, in place of the journal', await a.isVisible('#acc-in') && !await a.isVisible('.wrap') && !await a.isVisible('.tabs'));
  await a.goBack(); check('Back returns to the journal', await a.isVisible('#p-hunter') && !await a.isVisible('#accpg'));
  await a.goto(URL0 + '#login'); await a.waitForTimeout(300); check('the page has its own address', await a.isVisible('#acc-in'));
  await a.click('#acc-x'); await leave(a); check('and can be passed by', await a.isVisible('#p-hunter') && !/login/.test(a.url())); await a.click('#logout');
  await a.screenshot({ path: path.join(__dirname, 'out', 'acct-out.png') });

  // ---- a new account takes the journal already in the browser ----
  await signIn(a, 'ann');
  check('signed in', await st(a) === 'ok', await st(a));
  check('the journal here goes up to a new account', db.ann && db.ann.data.sheet.name === 'Mabel');
  check('the code is gone from the address', !/code=/.test(a.url()), a.url());
  check('the tab bar shows a log out icon', await a.getAttribute('#logout', 'data-tip') === 'Log out' && await a.isVisible('#logout .i-out') && !await a.isVisible('#logout .i-in'));
  await a.hover('#logout'); await a.waitForTimeout(600); await a.screenshot({ path: path.join(__dirname, 'out', 'acct-tip-out.png'), clip: { x: 800, y: 0, width: 300, height: 110 } });
  check('the tooltip shows and is not cut off', await a.evaluate(() => getComputedStyle(document.querySelector('#logout'), '::after').opacity === '1' && document.documentElement.scrollWidth <= innerWidth));
  await a.evaluate(() => { location.hash = '#login'; }); await a.waitForTimeout(300); await a.screenshot({ path: path.join(__dirname, 'out', 'acct-in.png') }); await a.click('#acc-x');
  check('and it closes', !await a.isVisible('#accpg') && await a.isVisible('.tabs'));
  await name(a, 'Mabel Two');
  check('an edit reaches the account', await saved('ann', 'Mabel Two'));
  await a.waitForTimeout(400);
  let writes = log.filter(l => /PATCH|POST/.test(l)).length;
  await a.reload(); await until(a, 'ok'); await a.waitForTimeout(2300);
  check('loading again writes nothing', log.filter(l => /PATCH|POST/.test(l)).length === writes);
  await a.click('#t-guide'); await a.evaluate(() => window.__journal.scheduleSave()); await a.waitForTimeout(2300);
  check('changing tabs writes nothing', log.filter(l => /PATCH|POST/.test(l)).length === writes);

  // ---- a second, blank device ----
  const ph = await device({ width: 390, height: 844 });
  await signIn(ph, 'ann');
  check('a blank device picks the journal up without asking', await get(ph) === 'Mabel Two' && await st(ph) === 'ok', await get(ph));
  await name(ph, 'Mabel Three'); await saved('ann', 'Mabel Three');
  await focus(a); check('the first device catches up', await get(a) === 'Mabel Three', await get(a));
  check('and stays on the tab it was on', await a.isVisible('#p-guide'));

  // ---- both changed ----
  await ph.waitForTimeout(400); down = true;
  await name(ph, 'Phone'); await until(ph, 'wait'); check('offline: says so and keeps the change', await st(ph) === 'wait');
  down = false; await name(a, 'Laptop'); await saved('ann', 'Laptop'); await a.waitForTimeout(300);
  await focus(ph);
  check('two different copies: the player is asked', await st(ph) === 'ask' && await ph.isVisible('#accdlg'));
  check('and nothing was overwritten', db.ann.data.sheet.name === 'Laptop' && await get(ph) === 'Phone');
  check('phone: no sideways scroll', await ph.evaluate(() => document.documentElement.scrollWidth <= innerWidth && document.querySelector('#accdlg').scrollWidth <= document.querySelector('#accdlg').clientWidth));
  await ph.waitForTimeout(300); await ph.screenshot({ path: path.join(__dirname, 'out', 'acct-ask-phone.png') });
  const [dl] = await Promise.all([ph.waitForEvent('download'), ph.click('[data-acc=get-acct]')]);
  const file = JSON.parse(fs.readFileSync(await dl.path(), 'utf8'));
  check('the other copy downloads as a backup', file.app === 'hunters-journal' && file.journal.sheet.name === 'Laptop');
  await ph.click('[data-acc=send]'); await saved('ann', 'Phone'); await until(ph, 'ok');
  check('keeping this browser\'s copy replaces the account\'s', db.ann.data.sheet.name === 'Phone');
  await focus(a); check('the other device follows', await get(a) === 'Phone', await get(a));
  down = true; await name(ph, 'Phone 2'); await until(ph, 'wait'); down = false; await name(a, 'Laptop 2'); await saved('ann', 'Laptop 2'); await a.waitForTimeout(300);
  await focus(ph); await ph.click('[data-acc=take]');
  check('keeping the account\'s copy', await get(ph) === 'Laptop 2' && await st(ph) === 'ok');

  // ---- an answer lost on its way back is not a second copy ----
  loseAnswer = true; await name(ph, 'Lost answer'); await saved('ann', 'Lost answer'); await until(ph, 'wait'); await focus(ph);
  check('a lost answer does not ask', await st(ph) === 'ok', await st(ph));

  // ---- the session is renewed ----
  await ph.evaluate(() => { window.__journal.acct.sess.exp = 0; }); await focus(ph);
  check('an old token is renewed', log.includes('REFRESH') && await st(ph) === 'ok');
  Object.keys(tokens).forEach(k => delete tokens[k]); await focus(ph);
  check('a refused token is renewed too', await st(ph) === 'ok', await st(ph));

  // ---- signing out ----
  down = true; await name(ph, 'Not sent'); await ph.evaluate(() => document.querySelector('#logout').click()); await ph.waitForTimeout(800);
  check('will not sign out with changes unsent', await ph.isVisible('#acc-out') && /Not logged out/.test(await ph.textContent('#acc-msg')), await ph.textContent('#acc-msg'));
  down = false; await Promise.all([ph.waitForNavigation(), ph.click('#acc-out')]); await ph.waitForTimeout(500);
  check('signing out sends the last change', db.ann.data.sheet.name === 'Not sent');
  await ph.screenshot({ path: path.join(__dirname, 'out', 'acct-out-phone.png') });
  check('phone: the page fits', await ph.evaluate(() => document.querySelector('#accpg').scrollWidth <= innerWidth));
  check('and leaves a blank journal behind', await get(ph) === '' && await ph.evaluate(() => !(localStorage.getItem('hunters-journal-v1') || '').includes('Not sent')));
  check('logging out ends on the log in page', await ph.isVisible('#acc-in') && /logged out/.test(await ph.textContent('#acc-msg')));
  await signIn(ph, 'bob');
  await ph.waitForTimeout(200); check('a new account goes straight to the character creator', await ph.isVisible('#mk-h') && /Welcome/.test(await ph.textContent('#mk-h')) && !await ph.isVisible('.wrap'));
  check('the next player starts blank', await get(ph) === '' && db.bob && db.bob.data.sheet.name === '');

  // ---- a session that ran out, then someone else signs in ----
  const expire = async p => { Object.keys(tokens).forEach(k => delete tokens[k]); Object.keys(refresh).forEach(k => delete refresh[k]); await p.evaluate(() => window.__journal.accSync()); };
  await focus(a); await expire(a);
  check('a dead session: journal kept, asks to sign in again', await st(a) === 'old' && await get(a) === 'Not sent', await st(a));
  await signIn(a, 'bob');
  check('someone else\'s clean copy never reaches the new account', await get(a) === '' && db.bob.data.sheet.name === '' && await st(a) === 'ok', await get(a));
  await name(a, 'Bob here'); await saved('bob', 'Bob here'); await a.waitForTimeout(300); await expire(a); await name(a, 'Bob unsent'); await a.waitForTimeout(700);
  await signIn(a, 'ann');
  check('someone else\'s unsent copy: asked', await st(a) === 'ask' && /Another player/.test(await a.textContent('#accdlg-h')));
  await a.screenshot({ path: path.join(__dirname, 'out', 'acct-foreign.png') });
  await a.click('[data-acc=theirs]'); await until(a, 'ok');
  check('then the right journal opens', await get(a) === 'Not sent' && db.ann.data.sheet.name === 'Not sent', await get(a));

  // ---- someone who has never been here, and someone who has, on a new device ----
  const fresh = async () => { const x = await b.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' }); await x.route('https://hxdljberlzflbzmbjbwu.supabase.co/**', supa); await x.addInitScript(() => { const f = () => { if (document.querySelector('#mk-h')) sessionStorage.setItem('sawmk', '1'); if (document.querySelector('.wrap') && document.querySelector('.wrap').getClientRects().length && window.__journal && !window.__journal.S().sheet.name) sessionStorage.setItem('sawblank', '1'); requestAnimationFrame(f); }; f(); }); const p = await x.newPage(); p.on('pageerror', e => errs.push('PAGEERR ' + e.message)); await p.goto(URL0); await p.waitForTimeout(300); return p; };
  const sawIt = (p, k) => p.evaluate(x => !!sessionStorage.getItem(x), k);
  let f = await fresh(); await signIn(f, 'ann'); await f.waitForTimeout(300);
  check('a returning player on a new device goes straight to their hunter, with no creator and no blank journal on the way', await get(f) === 'Not sent' && await f.isVisible('.wrap') && !await sawIt(f, 'sawmk') && !await sawIt(f, 'sawblank'), [await sawIt(f, 'sawmk'), await sawIt(f, 'sawblank')]);
  await f.context().close();
  f = await fresh(); deny = true; await f.click('#acc-in'); await f.waitForTimeout(900); deny = false;
  check('a newcomer whose log in did not finish is back on the log in page', await f.isVisible('#acc-in') && /cancelled/.test(await f.textContent('#acc-msg')) && !await sawIt(f, 'sawmk'));
  await signIn(f, 'zoe'); await f.waitForTimeout(300); check('a brand new account: the creator is the first thing they see', await f.isVisible('#mk-h') && !await sawIt(f, 'sawblank') && db.zoe.rev === 1);
  await f.click('[data-mk="next"]'); await f.locator('.mkcard').nth(2).click(); const pb = await f.evaluate(() => window.__journal.S().sheet.playbook); await f.click('[data-mk="next"]');
  await f.click('#w-name'); await f.keyboard.type('Zoe Q', { delay: 700 });   // slow enough for saves to go out while typing
  check('saving to the account does not disturb the typing', await f.inputValue('#w-name') === 'Zoe Q' && await f.evaluate(() => document.activeElement.id) === 'w-name'); check('answers reach the account as they go', await saved('zoe', 'Zoe Q') && db.zoe.data.sheet.playbook === pb);
  const f2 = await fresh(); await signIn(f2, 'zoe'); await f2.waitForTimeout(300); check('and another device carries on with the same hunter', await f2.isVisible('#mk-h') && await get(f2) === 'Zoe Q'); await f.context().close(); await f2.context().close();

  // ---- decide later ----
  const c = await device(); await name(c, 'Mine'); await c.waitForTimeout(700); await signIn(c, 'ann');
  check('a journal made before signing in: asked', await st(c) === 'ask');
  await c.waitForTimeout(300); await c.screenshot({ path: path.join(__dirname, 'out', 'acct-ask.png') });
  await c.click('[data-acc=later]'); await c.click('#logout');
  check('deciding later touches neither', await get(c) === 'Mine' && db.ann.data.sheet.name === 'Not sent' && await c.isVisible('#acc-in'));

  // ---- cancelled, forged and hostile ----
  deny = true; await c.click('#acc-in'); await c.waitForTimeout(900); deny = false;
  check('cancelling says so and changes nothing', await st(c) === 'off' && await get(c) === 'Mine' && !/error=/.test(c.url()));
  await c.goto(URL0 + '?code=forged'); await c.waitForTimeout(500);
  check('a code this browser did not ask for is ignored', await st(c) === 'off' && !await c.evaluate(() => window.__journal.acct.sess));
  const e = await device(); await signIn(e, 'eve'); await leave(e); await e.evaluate(() => { location.hash = '#login'; }); await e.waitForTimeout(200);
  check('a display name is only ever text', !await e.evaluate(() => window.__pwn) && (await e.textContent('#acc-body')).includes('<img'));

  // ---- two tabs ----
  const t2 = await e.context().newPage(); await t2.goto(URL0); await until(t2, 'ok');
  check('opening a second tab writes nothing', db.eve.rev === 1, db.eve.rev);
  await name(e, 'Tab one'); await saved('eve', 'Tab one'); await e.waitForTimeout(300);
  await focus(t2); check('a second tab catches up', await get(t2) === 'Tab one', await get(t2));
  await e.click('#acc-x'); await leave(e);
  // watch every frame, before and after the reload: only the journal and then the Discord page may ever be drawn
  const watch = () => { const f = () => { try { const vis = q => { const n = document.querySelector(q); return !!n && n.getClientRects().length > 0; }; const l = JSON.parse(sessionStorage.getItem('seen') || '[]'), v = [vis('#acc-out') && 'logout-page', vis('.wrap') && 'journal', vis('#acc-in') && 'discord'].filter(Boolean).join('+') || 'none'; if (l[l.length - 1] !== v) { l.push(v); sessionStorage.setItem('seen', JSON.stringify(l)); } } catch (x) {} requestAnimationFrame(f); }; f(); };
  await e.addInitScript(watch); await e.evaluate(watch);
  await Promise.all([e.waitForNavigation({ waitUntil: 'load' }), e.click('#logout')]); await e.waitForTimeout(600); check('one press of the icon logs out', await e.isVisible('#acc-in'));
  const seen = (await e.evaluate(() => JSON.parse(sessionStorage.getItem('seen')))).filter(v => v !== 'none');
  check('nothing flashes on the way out', seen.join() === 'journal,discord', seen.join()); await t2.waitForTimeout(1200);
  check('signing out in one tab clears the other', await get(t2) === '' && !(await e.evaluate(() => localStorage.getItem('hunters-journal-v1') || '')).includes('Tab one'));

  await b.close(); web.close();
  results.forEach(r => console.log(r.join(' | ')));
  errs.forEach(x => console.log(x));
  console.log('TOTAL', results.length, 'FAIL', results.filter(r => r[0] === 'FAIL').length + errs.length);
  process.exit(results.some(r => r[0] === 'FAIL') || errs.length ? 1 : 0);
})().catch(e => { results.forEach(r => console.log(r.join(' | '))); console.log(errs.join('\n')); console.error(e); process.exit(1); });

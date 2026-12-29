/* Takes the pictures of the six dice pairs that Settings shows: img/dice-<id>.webp. Run it again after changing a pair in DICE (index.html).
   First serve the folder (npm start), then: node tools/shoot_dice.js [address]   (the address is http://localhost:5173 unless given) */
var chromium = require('playwright').chromium, fs = require('fs'), path = require('path');
var base = (process.argv[2] || 'http://localhost:5173').replace(/\/$/, ''), img = path.join(__dirname, '..', 'img');
(async function () {
  var b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  async function shoot(id) {
    var p = await b.newPage({ viewport: { width: 1400, height: 900 }, deviceScaleFactor: 2 });
    await p.addInitScript(function (s) { localStorage.setItem('hunters-journal-v1', s); }, JSON.stringify({ dice: id }));
    await p.goto(base + '/#play');
    await p.waitForFunction(function () { return window.__d3 && __d3.state === 'on' && __d3.env && __d3.floorOn; }, null, { timeout: 40000 });
    await p.evaluate(function () {   // both dice six up, so the sigil shows
      document.querySelector('#dice').className = 'dice';
      document.querySelectorAll('#dice .slot').forEach(function (s) { s.setAttribute('aria-label', 'Die showing 6'); });
      document.querySelector('#dice').classList.add('six');
    });
    await p.waitForTimeout(2500);   // tiles and relief maps arrive one by one
    var url = await p.evaluate(function () {
      var c = __d3.canvas, o = document.createElement('canvas'), h, w;
      __d3.renderer.render(__d3.scene, __d3.cam);
      h = Math.min(c.height * .72, c.width * .6); w = h * 5 / 3; o.width = 480; o.height = 288;
      o.getContext('2d').drawImage(c, (c.width - w) / 2, (c.height - h) * .42, w, h, 0, 0, 480, 288);
      return o.toDataURL('image/webp', .82);
    });
    fs.writeFileSync(path.join(img, 'dice-' + id + '.webp'), Buffer.from(url.split(',')[1], 'base64'));
    console.log(id, fs.statSync(path.join(img, 'dice-' + id + '.webp')).size);
    await p.close();
  }
  var ids = ['bone', 'tank', 'rig', 'core', 'halo', 'blood'];
  await Promise.all([ids.slice(0, 3), ids.slice(3)].map(async function (l) { for (var i = 0; i < l.length; i++) await shoot(l[i]); }));
  await b.close();
})();

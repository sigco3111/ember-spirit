import { chromium } from '/downloads/ember/node_modules/playwright-core/index.mjs';
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--autoplay-policy=no-user-gesture-required'] });
const pg = await b.newPage({ viewport: { width: 390, height: 844 } });
pg.on('pageerror', e => console.log('PAGEERR', e.message));
await pg.goto('http://localhost:4174/', { waitUntil: 'networkidle', timeout: 60000 });
await pg.waitForFunction('window.__ready === true', null, { timeout: 90000 });
await pg.evaluate(() => __dbg.setStarted());
await new Promise(r => setTimeout(r, 500));
const sky0 = await pg.evaluate(() => '#' + __dbg.scene.background.getHexString());
await pg.screenshot({ path: '/downloads/r8_sky0.png' });

// move around to exercise footsteps
await pg.evaluate(() => { window.dispatchEvent(new KeyboardEvent('keydown', { key: 'w' })); });
await new Promise(r => setTimeout(r, 3000));
await pg.evaluate(() => { window.dispatchEvent(new KeyboardEvent('keyup', { key: 'w' })); });

// fill all zones (reuse pattern)
await pg.evaluate(async () => {
  for (const q of __dbg.Q) {
    const zb = __dbg.biomeOf(q.cell);
    if (!__dbg.water[q.cell]) {
      const sps = ({ grass: ['horse'], jungle: ['fox'], snow: ['husky'], desert: ['alpaca'], rock: ['stag'] })[zb];
      if (!__dbg.animals.some(a => q.cells.includes(a.cell) && !a.swim)) await __dbg.spawnAnimal(sps[0], q.cell);
    }
    let planted = 0;
    for (const c of q.cells) {
      __dbg.M[c] = 85;
      if (planted >= 12) continue;
      if (__dbg.water[c] || __dbg.pond[c] || __dbg.plantAt.has(c)) continue;
      const p = await __dbg.spawnPlant(c, __dbg.biomeOf(c), 2);
      if (p) { p.healthy = true; planted++; }
    }
    __dbg.tick(3);
  }
});
const r = await pg.evaluate(async () => {
  __dbg.tick(3);
  await new Promise(r => setTimeout(r, 2500)); // let colT tick apply sky
  __dbg.tick(3);
  await new Promise(r => setTimeout(r, 1000));
  return { eco: +__dbg.eco().toFixed(2), sky: '#' + __dbg.scene.background.getHexString(), done: __dbg.Q.filter(q => q.done).length };
});
console.log('sky before:', sky0, 'after:', r.sky, 'eco:', r.eco, 'done:', r.done, sky0 !== r.sky && r.eco > .5 ? 'SKY-PASS' : 'SKY-FAIL');
await pg.screenshot({ path: '/downloads/r8_sky1.png' });

// flowers appeared? count scene children groups near done zone... check via flower objects: count meshes with flower materials is hard; instead check ending fired
const end = await pg.evaluate(() => !!__dbg.ending);
console.log('ending:', end ? 'PASS' : 'FAIL');

// mute button
const mb = await pg.evaluate(() => { const b = document.getElementById('mbtn'); if (!b) return { fail: 'no button' }; const t0 = b.textContent; b.click(); return { t0, t1: b.textContent }; });
console.log('mute:', JSON.stringify(mb), (mb.t1 === '🔇') ? 'PASS' : 'FAIL');
await b.close();

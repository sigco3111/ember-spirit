import { chromium } from '/downloads/ember/node_modules/playwright-core/index.mjs';
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'] });
const pg = await b.newPage({ viewport: { width: 390, height: 844 } });
pg.on('pageerror', e => console.log('PAGEERR', e.message));
await pg.goto('http://localhost:4174/', { waitUntil: 'networkidle', timeout: 60000 });
await pg.waitForFunction('window.__ready === true', null, { timeout: 90000 });
await pg.evaluate(() => __dbg.setStarted());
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
const st = await pg.evaluate(() => ({ done: __dbg.Q.filter(q => q.done).length, ending: !!__dbg.ending }));
console.log('zones:', JSON.stringify(st));
// wait for bloom
for (let k = 0; k < 30; k++) {
  await new Promise(r => setTimeout(r, 5000));
  const t = await pg.evaluate(() => __dbg.ending ? __dbg.ending.t : -1);
  if (t > 3.2) { console.log('bloom t', t.toFixed(1), 'after', (k+1)*5, 's'); break; }
}
// stand near pole facing the flower
await pg.evaluate(async () => {
  let best = -1, by = -2;
  for (let i = 0; i < __dbg.N; i++) { const y = __dbg.dirs[i].y; if (y > by && y < 0.86 && !__dbg.water[i]) { by = y; best = i; } }
  __dbg.tpCell(best);
  // face the pole: adjust heading via evaluate on exposed dirs
  const d = __dbg.dirs[best].clone();
  const pole = d.clone().set(0, 1, 0);
  const h = pole.addScaledVector(d, -pole.dot(d)).normalize();
  // use tpCell then override heading through internal vector: not exposed; approximate by moving forward
  window.__h = h;
});
// walk toward the pole for a moment so the camera trails behind facing it
await pg.evaluate(() => { const ev = new KeyboardEvent('keydown', { key: 'w' }); window.dispatchEvent(ev); });
await new Promise(r => setTimeout(r, 1200));
await pg.evaluate(() => { const ev = new KeyboardEvent('keyup', { key: 'w' }); window.dispatchEvent(ev); });
await new Promise(r => setTimeout(r, 800));
await pg.screenshot({ path: '/downloads/r4_ending2.png' });
console.log('shot saved');
await b.close();

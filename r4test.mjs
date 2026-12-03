import { chromium } from '/downloads/ember/node_modules/playwright-core/index.mjs';
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'] });
const pg = await b.newPage({ viewport: { width: 390, height: 844 } });
pg.on('pageerror', e => console.log('PAGEERR', e.message));
await pg.goto('http://localhost:4174/', { waitUntil: 'networkidle', timeout: 60000 });
await pg.waitForFunction('window.__dbg && window.__ready === true', null, { timeout: 90000 });
await pg.evaluate(() => __dbg.setStarted());
await new Promise(r => setTimeout(r, 300));
const startedOk = await pg.evaluate(() => document.getElementById('msg').textContent.length > 0);
console.log('started:', startedOk);

// T1: big animal guaranteed
const t1 = await pg.evaluate(() => ({ big: __dbg.animals.filter(a => a.size === 'big').length, total: __dbg.animals.length, list: __dbg.animals.map(a => a.species) }));
console.log('T1 big animals:', JSON.stringify(t1), t1.big >= 1 ? 'PASS' : 'FAIL');

// helper injected
await pg.evaluate(() => {
  window.__fillZone = async (q, nPlant) => {
    const zb = __dbg.biomeOf(q.cell);
    if (!__dbg.water[q.cell]) {
      const sps = ({ grass: ['horse'], jungle: ['fox'], snow: ['husky'], desert: ['alpaca'], rock: ['stag'] })[zb];
      if (!__dbg.animals.some(a => q.cells.includes(a.cell) && !a.swim)) await __dbg.spawnAnimal(sps[0], q.cell);
    }
    let planted = 0;
    for (const c of q.cells) {
      __dbg.M[c] = 85;
      if (planted >= nPlant) continue;
      if (__dbg.water[c] || __dbg.pond[c] || __dbg.plantAt.has(c)) continue;
      const p = await __dbg.spawnPlant(c, __dbg.biomeOf(c), 2);
      if (p) { p.healthy = true; planted++; }
    }
    __dbg.tick(3);
    return { planted, lifeAvg: +q.lifeAvg.toFixed(2), animalOk: !!q.animalOk, done: q.done, water: !!__dbg.water[q.cell], hinted: !!q.hinted };
  };
});

// T2+T3: zone 0 without animal then with animal
const t2 = await pg.evaluate(async () => {
  const q = __dbg.Q[0];
  if (__dbg.water[q.cell]) return { skip: true };
  let planted = 0;
  for (const c of q.cells) {
    __dbg.M[c] = 85;
    if (planted >= 12) continue;
    if (__dbg.water[c] || __dbg.pond[c] || __dbg.plantAt.has(c)) continue;
    const p = await __dbg.spawnPlant(c, __dbg.biomeOf(c), 2);
    if (p) { p.healthy = true; planted++; }
  }
  __dbg.tick(3);
  return { planted, lifeAvg: +q.lifeAvg.toFixed(2), done: q.done, hinted: !!q.hinted };
});
console.log('T2 plants only:', JSON.stringify(t2), (t2.skip || (t2.lifeAvg > .5 && !t2.done && t2.hinted)) ? 'PASS' : 'FAIL');

const t3 = await pg.evaluate(async () => {
  const q = __dbg.Q[0];
  if (__dbg.water[q.cell]) return { skip: true };
  const zb = __dbg.biomeOf(q.cell);
  const sps = ({ grass: ['horse'], jungle: ['fox'], snow: ['husky'], desert: ['alpaca'], rock: ['stag'] })[zb];
  await __dbg.spawnAnimal(sps[0], q.cell);
  __dbg.tick(3);
  return { animalOk: !!q.animalOk, done: q.done };
});
console.log('T3 + animal:', JSON.stringify(t3), (t3.skip || t3.done) ? 'PASS' : 'FAIL');

// T4: fill all remaining zones -> ending
const t4 = await pg.evaluate(async () => {
  const per = [];
  for (const q of __dbg.Q) { if (!q.done) per.push({ id: q.id, ...(await window.__fillZone(q, 12)) }); }
  return { per, done: __dbg.Q.filter(q => q.done).length, ending: !!__dbg.ending };
});
console.log('T4 zones:', JSON.stringify(t4.per));
console.log('T4 done:', t4.done, '/12 ending:', t4.ending, (t4.done === 12 && t4.ending) ? 'PASS' : 'FAIL');

let t5 = {};
for (let k = 0; k < 24; k++) {
  await new Promise(r => setTimeout(r, 5000));
  t5 = await pg.evaluate(() => {
    const e = __dbg.ending;
    if (!e) return { fail: 'no ending' };
    return { t: +e.t.toFixed(1), scale: +e.g.scale.x.toFixed(2), petalR: +Math.hypot(e.petals[0].position.x, e.petals[0].position.z).toFixed(1), said: !!e.said };
  });
  if (t5.t > 7) break;
}
console.log('T5 bloom:', JSON.stringify(t5), (t5.scale > 0.85 && t5.petalR > 5 && t5.said) ? 'PASS' : 'FAIL');
await pg.screenshot({ path: '/downloads/r4_ending.png' });

// T6: ghost preview colors
const t6 = await pg.evaluate(async () => {
  let gc = -1, dc = -1, wc = -1;
  for (let i = 0; i < __dbg.N; i++) {
    if (__dbg.water[i] || __dbg.pond[i] || __dbg.plantAt.has(i)) continue;
    if (gc < 0 && __dbg.biomeOf(i) === 'grass') gc = i;
    else if (dc < 0 && __dbg.biomeOf(i) === 'desert') dc = i;
  }
  for (let i = 0; i < __dbg.N; i++) if (__dbg.water[i]) { wc = i; break; }
  const raf2 = () => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
  __dbg.carry.push({ type: 'seed', biome: 'grass' });
  __dbg.M[gc] = 85; __dbg.tpCell(gc); await raf2();
  const green = { vis: __dbg.ghost.visible, col: __dbg.ghost.material.color.getHexString() };
  __dbg.M[dc] = 85; __dbg.tpCell(dc); await raf2();
  const yellow = { vis: __dbg.ghost.visible, col: __dbg.ghost.material.color.getHexString() };
  __dbg.M[dc] = 5; await raf2();
  const red = { vis: __dbg.ghost.visible, col: __dbg.ghost.material.color.getHexString() };
  __dbg.tpCell(wc); await raf2();
  const onWater = { vis: __dbg.ghost.visible };
  return { green, yellow, red, onWater };
});
console.log('T6 ghost:', JSON.stringify(t6), (t6.green.vis && t6.green.col === '7dff8a' && t6.yellow.col === 'ffd94d' && t6.red.col === 'ff5a4d' && !t6.onWater.vis) ? 'PASS' : 'FAIL');
await pg.screenshot({ path: '/downloads/r4_ghost.png' });
await b.close();

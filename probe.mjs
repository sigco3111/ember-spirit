import { chromium } from '/downloads/ember/node_modules/playwright-core/index.mjs';
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'] });
const pg = await b.newPage({ viewport: { width: 390, height: 844 } });
pg.on('pageerror', e => console.log('PAGEERR', e.message));
pg.on('console', m => { if (m.type() === 'error') console.log('CONSOLE', m.text().slice(0, 200)); });
await pg.goto('http://localhost:4174/', { waitUntil: 'networkidle', timeout: 60000 });
await pg.waitForFunction('window.__dbg && __dbg.wizN !== undefined', null, { timeout: 60000 });
const r1 = await pg.evaluate(() => { __dbg.setStarted(); return { clipT: __dbg.clipT, anims: __dbg.anims.slice(0,3) }; });
await new Promise(r => setTimeout(r, 2000));
const r2 = await pg.evaluate(() => ({ clipT: __dbg.clipT, curA: __dbg.curA }));
console.log('frame alive check:', JSON.stringify(r1), JSON.stringify(r2), r1.clipT !== r2.clipT ? 'FRAMES RUNNING' : 'FRAMES STALLED');
const g = await pg.evaluate(async () => {
  let gc = -1;
  for (let i = 0; i < __dbg.N; i++) if (!__dbg.water[i] && !__dbg.pond[i] && !__dbg.plantAt.has(i) && __dbg.biomeOf(i) === 'grass') { gc = i; break; }
  __dbg.carry.push({ type: 'seed', biome: 'grass' });
  __dbg.M[gc] = 85; __dbg.tpCell(gc);
  await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(r))));
  return { vis: __dbg.ghost.visible, col: __dbg.ghost.material.color.getHexString(), carryLen: __dbg.carry.length, sWater: !!__dbg.water[__dbg.sCell], msg: document.getElementById('msg').textContent };
});
console.log('ghost probe:', JSON.stringify(g));
await b.close();

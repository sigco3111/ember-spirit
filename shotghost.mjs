import { chromium } from '/downloads/ember/node_modules/playwright-core/index.mjs';
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'] });
const pg = await b.newPage({ viewport: { width: 390, height: 844 } });
await pg.goto('http://localhost:4174/', { waitUntil: 'networkidle', timeout: 60000 });
await pg.waitForFunction('window.__ready === true', null, { timeout: 90000 });
await pg.evaluate(() => __dbg.setStarted());
const r = await pg.evaluate(async () => {
  let gc = -1;
  for (let i = 0; i < __dbg.N; i++) if (!__dbg.water[i] && !__dbg.pond[i] && !__dbg.plantAt.has(i) && __dbg.biomeOf(i) === 'grass') { gc = i; break; }
  __dbg.carry.push({ type: 'seed', biome: 'grass' });
  __dbg.M[gc] = 85; __dbg.tpCell(gc);
  await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
  return { vis: __dbg.ghost.visible };
});
await new Promise(r => setTimeout(r, 1500));
await pg.screenshot({ path: '/downloads/r4_ghost_green.png' });
console.log('ghost shot', JSON.stringify(r));
await b.close();

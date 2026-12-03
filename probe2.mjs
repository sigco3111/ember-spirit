import { chromium } from '/downloads/ember/node_modules/playwright-core/index.mjs';
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'] });
const pg = await b.newPage({ viewport: { width: 390, height: 844 } });
pg.on('pageerror', e => console.log('PAGEERR', e.message));
await pg.goto('http://localhost:4174/', { waitUntil: 'networkidle', timeout: 60000 });
await pg.waitForFunction('window.__dbg && __dbg.wizN !== undefined', null, { timeout: 60000 });
await pg.evaluate(() => __dbg.setStarted());
await new Promise(r => setTimeout(r, 1000));
const out = await pg.evaluate(async () => {
  let gc = -1;
  for (let i = 0; i < __dbg.N; i++) if (!__dbg.water[i] && !__dbg.pond[i] && !__dbg.plantAt.has(i) && __dbg.biomeOf(i) === 'grass') { gc = i; break; }
  __dbg.carry.push({ type: 'seed', biome: 'grass' });
  __dbg.M[gc] = 85; __dbg.tpCell(gc);
  await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(r))));
  return { dbg: window.__ghostDbg, sCell: __dbg.sCell, gc };
});
console.log(JSON.stringify(out));
await b.close();

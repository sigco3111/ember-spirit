import { chromium } from '/downloads/ember/node_modules/playwright-core/index.mjs';
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'] });
for (const [name, vp] of [['phone', { width: 390, height: 844 }], ['desktop', { width: 1280, height: 800 }]]) {
  const ctx = await b.newContext({ viewport: vp });
  const pg = await ctx.newPage();
  pg.on('pageerror', e => console.log('PAGEERR', e.message));
  await pg.goto('http://localhost:4174/', { waitUntil: 'networkidle', timeout: 90000 });
  await pg.waitForFunction('window.__ready === true', null, { timeout: 120000 });
  // make a save so both buttons appear, then reload
  await pg.evaluate(async () => { __dbg.setStarted(); __dbg.carry.push({ type: 'seed', biome: 'grass' }); __dbg.saveRun(); });
  await pg.goto(pg.url(), { waitUntil: 'networkidle', timeout: 90000 });
  await pg.waitForFunction('window.__ready === true', null, { timeout: 120000 });
  await new Promise(r => setTimeout(r, 1500));
  const geo = await pg.evaluate(() => {
    const el = (s) => { const e = document.querySelector(s); if (!e) return null; const r = e.getBoundingClientRect(); return { t: r.top, b: r.bottom, txt: (e.textContent || '').slice(0, 20) }; };
    const press = el('#press');
    const btns = [...document.querySelectorAll('#dbtn')].map(b => { const r = b.getBoundingClientRect(); return { t: r.top, b: r.bottom, txt: b.textContent }; });
    const overlap = (a, c) => a && c && a.b > c.t && a.t < c.b;
    return { press, btns, overlaps: btns.map(c => overlap(press, c) || overlap(c, press)) };
  });
  console.log(name, JSON.stringify(geo), geo.overlaps.some(Boolean) ? 'OVERLAP-FAIL' : 'NO-OVERLAP-PASS');
  await pg.screenshot({ path: `/downloads/r7_title_${name}.png` });
  await ctx.close();
}
await b.close();

// Build 3e: a (mocked) gamepad moves, looks and fires in first-person Survival
import { chromium } from '/opt/npm-tools/node_modules/playwright/index.mjs';
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 800, height: 450 } });
await page.addInitScript(() => {
  if (!sessionStorage.getItem('init')) { sessionStorage.setItem('init', '1'); localStorage.clear(); localStorage.setItem('mfz:settings', JSON.stringify({ shadows: false, intro: false })); }
  window.__pad = { connected: true, axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })) };
  navigator.getGamepads = () => [window.__pad];
});
const errs = []; page.on('pageerror', e => errs.push(e.message));
let fails = 0; const ok = (c, msg) => { console.log((c ? 'PASS ' : 'FAIL ') + msg); if (!c) fails++; };
await page.goto('http://localhost:8765/index.html'); await page.waitForTimeout(800);
await page.click('#newBtn'); await page.waitForFunction(() => window.__mfz.ses && __mfz.ses.survival, null, { timeout: 90000 }); await page.waitForTimeout(2500);
await page.evaluate(() => { const s = __mfz.ses; s.me.hp = 1e9; s.world.zombies.forEach(z => z.dead = true); });
const a = await page.evaluate(() => ({ x: __mfz.ses.me.x, z: __mfz.ses.me.z, yaw: __mfz.ses.cam.yaw }));
await page.evaluate(() => { __pad.axes = [0, -1, 0.9, 0]; }); await page.waitForTimeout(700); await page.evaluate(() => { __pad.axes = [0, 0, 0, 0]; });
const b = await page.evaluate(() => ({ x: __mfz.ses.me.x, z: __mfz.ses.me.z, yaw: __mfz.ses.cam.yaw }));
ok(Math.hypot(b.x - a.x, b.z - a.z) > 3, `left stick moves (${Math.hypot(b.x - a.x, b.z - a.z).toFixed(1)})`);
ok(Math.abs(b.yaw - a.yaw) > 0.3, `right stick looks (yaw ${a.yaw.toFixed(2)} -> ${b.yaw.toFixed(2)})`);
await page.evaluate(() => { __pad.buttons[7] = { pressed: true, value: 1 }; }); await page.waitForTimeout(100);
const sw = await page.evaluate(() => __mfz.ses.me.swingT > 0 || __mfz.ses.me.meleeT > 0 || __mfz.ses.me.shotT > 0);
await page.evaluate(() => { __pad.buttons[7] = { pressed: false, value: 0 }; });
ok(sw, 'right trigger attacks');
await page.evaluate(() => { __pad.buttons[3] = { pressed: true, value: 1 }; }); await page.waitForTimeout(100); await page.evaluate(() => { __pad.buttons[3] = { pressed: false, value: 0 }; }); await page.waitForTimeout(100);
ok(await page.evaluate(() => __mfz.ses.ui === 'inv'), 'Y opens the suitcase');
ok(!errs.length, 'no errors ' + JSON.stringify(errs));
console.log(fails ? 'FAILED' : 'ALL PASSED'); await browser.close();

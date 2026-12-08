// Build 3e: touch controls (emulated phone): joystick moves, right-side drag looks, FIRE swings, BAG opens the suitcase
import { chromium } from '/opt/npm-tools/node_modules/playwright/index.mjs';
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const ctx = await browser.newContext({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: false });
const page = await ctx.newPage();
await page.addInitScript(() => { if (!sessionStorage.getItem('init')) { sessionStorage.setItem('init', '1'); localStorage.clear(); localStorage.setItem('mfz:settings', JSON.stringify({ shadows: false, intro: false })); } });
const errs = []; page.on('pageerror', e => errs.push(e.message)); page.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
let fails = 0; const ok = (c, msg) => { console.log((c ? 'PASS ' : 'FAIL ') + msg); if (!c) fails++; };
await page.goto('http://localhost:8765/index.html'); await page.waitForTimeout(800);
await page.click('#newBtn'); await page.waitForFunction(() => window.__mfz.ses && __mfz.ses.survival, null, { timeout: 90000 }); await page.waitForTimeout(2500);
await page.evaluate(() => { const s = __mfz.ses; s.me.hp = 1e9; s.world.zombies.forEach(z => z.dead = true); });
ok(await page.evaluate(() => !document.getElementById('touch').classList.contains('hidden')), 'touch controls shown in survival');
const cdp = await ctx.newCDPSession(page);
const touch = async (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y, id]) => ({ x, y, id })) });
// joystick: press bottom-left, push up
const p0 = await page.evaluate(() => { const s = __mfz.ses; return { x: s.me.x, z: s.me.z, yaw: s.cam.yaw }; });
await touch('touchStart', [[120, 300, 1]]); for (let i = 1; i <= 6; i++) { await touch('touchMove', [[120, 300 - i * 12, 1]]); await page.waitForTimeout(30); }
await page.waitForTimeout(700); await touch('touchEnd', []);
const p1 = await page.evaluate(() => { const s = __mfz.ses; return { x: s.me.x, z: s.me.z }; });
const fw = [-Math.sin(p0.yaw), -Math.cos(p0.yaw)], mv = [p1.x - p0.x, p1.z - p0.z];
ok(Math.hypot(...mv) > 2 && (mv[0] * fw[0] + mv[1] * fw[1]) / Math.hypot(...mv) > 0.85, `joystick walks forward (${Math.hypot(...mv).toFixed(1)} units)`);
// look: drag on the right
await touch('touchStart', [[600, 150, 2]]); for (let i = 1; i <= 8; i++) { await touch('touchMove', [[600 - i * 15, 150, 2]]); await page.waitForTimeout(20); } await touch('touchEnd', []);
const y2 = await page.evaluate(() => __mfz.ses.cam.yaw);
ok(Math.abs(y2 - p0.yaw) > 0.1, `drag looks around (yaw ${p0.yaw.toFixed(2)} -> ${y2.toFixed(2)})`);
await page.screenshot({ path: '/tmp/touch.png' });
// FIRE button swings (fists)
const b = await page.evaluate(() => { const r = document.querySelector('#touch button[data-b="fire"]').getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; });
await touch('touchStart', [[b[0], b[1], 3]]); await page.waitForTimeout(60);
const sw = await page.evaluate(() => __mfz.ses.me.swingT > 0 || __mfz.ses.me.shotT > 0 || __mfz.ses.me.meleeT > 0);
await touch('touchEnd', []);
ok(sw, 'FIRE button attacks');
const bag = await page.evaluate(() => { const r = document.querySelector('#touch button[data-b="Tab"]').getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; });
await touch('touchStart', [[bag[0], bag[1], 4]]); await page.waitForTimeout(80); await touch('touchEnd', []); await page.waitForTimeout(200);
ok(await page.evaluate(() => __mfz.ses.ui === 'inv'), 'BAG button opens the suitcase');
await page.screenshot({ path: '/tmp/touch_inv.png' });
ok(errs.length === 0, 'no console errors ' + JSON.stringify(errs.slice(0, 2)));
console.log(fails ? 'FAILED' : 'ALL PASSED'); await browser.close();

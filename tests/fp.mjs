// Build 3e: first-person Survival: camera at the eyes, look, aim and melee from the camera, arms on screen, no own
// body, ceilings, walls, ADS zoom, crosshair, HUD and no console errors. Screenshots in /tmp/fp_*.png
import { chromium } from '/opt/npm-tools/node_modules/playwright/index.mjs';
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
await page.addInitScript(() => { if (!sessionStorage.getItem('init')) { sessionStorage.setItem('init', '1'); localStorage.clear(); localStorage.setItem('mfz:settings', JSON.stringify({ shadows: true, intro: false })); } });
const errs = []; page.on('pageerror', e => errs.push(e.message + ' ' + (e.stack || '').split('\n')[1])); page.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
let fails = 0; const ok = (c, msg) => { console.log((c ? 'PASS ' : 'FAIL ') + msg); if (!c) fails++; };
await page.goto('http://localhost:8765/index.html'); await page.waitForTimeout(800);
await page.click('#newBtn'); await page.waitForFunction(() => window.__mfz.ses && __mfz.ses.survival, null, { timeout: 90000 });
await page.waitForTimeout(2600);
const st = () => page.evaluate(() => { const s = __mfz.ses, c = s.cam, P = s.me; return { fp: !!c.fp, eye: c.eye, eyeH: c.eyeNow, P: [P.x, P.y, P.z], yaw: c.yaw, pyaw: P.yaw, pitch: c.pitch, zoom: c.zoom, fpLook: __mfz.input.fpLook, cur: document.getElementById('cursor').className, curT: document.getElementById('cursor').style.transform }; });
let s = await st();
ok(s.fp, 'survival uses the first-person camera');
ok(Math.abs(s.eye[1] - s.P[1] - 3.25) < 0.15 && Math.hypot(s.eye[0] - s.P[0], s.eye[2] - s.P[2]) < 0.2, `camera at eye height (${(s.eye[1] - s.P[1]).toFixed(2)})`);
ok(s.fpLook, 'mouse looks (fpLook on)');
ok(/fp/.test(s.cur) && s.curT.includes('480px') && s.curT.includes('270px'), 'centre crosshair: ' + s.cur + ' ' + s.curT);
// clear the start zombies away so tests are calm
await page.evaluate(() => { const s = __mfz.ses; s.me.hp = 1e9; for (const z of s.world.zombies) z.dead = true; });
await page.screenshot({ path: '/tmp/fp_start.png' });
// look: yaw and pitch follow input; the body turns with the view
await page.evaluate(() => { __mfz.input.lookX = 400; __mfz.input.lookY = -100; }); await page.waitForTimeout(150);
const s2 = await st();
ok(Math.abs(s2.yaw - s.yaw) > 0.5 && s2.pitch > 0.1, `looking turns the view (yaw ${s.yaw.toFixed(2)} -> ${s2.yaw.toFixed(2)}, pitch ${s2.pitch.toFixed(2)})`);
ok(Math.abs(((s2.pyaw - (s2.yaw + Math.PI)) % (2 * Math.PI) + 3 * Math.PI) % (2 * Math.PI) - Math.PI) < 0.05, 'the body faces where you look');
await page.evaluate(() => { __mfz.ses.cam.pitch = 0; __mfz.ses.cam.yaw = -Math.PI / 2 - 0.4; });   // away from the plane, then W
// moving: W goes where you look
const p0 = (await st()).P; await page.keyboard.down('KeyW'); await page.waitForTimeout(600); await page.keyboard.up('KeyW');
const s3 = await st(); const mv = [s3.P[0] - p0[0], s3.P[2] - p0[2]], fw = [-Math.sin(s3.yaw), -Math.cos(s3.yaw)];
ok((mv[0] * fw[0] + mv[1] * fw[1]) / (Math.hypot(...mv) || 1) > 0.9 && Math.hypot(...mv) > 2, `W walks the way you look (moved ${mv.map(v => v.toFixed(1))})`);
// own body hidden, arms on screen
const vm = await page.evaluate(() => { const s = __mfz.ses, o = s.drawOpts(); return { hide: o.hideMe, vm: o.vm.length, fp: o.fp }; });
ok(vm.hide && vm.fp && vm.vm >= 1, `own body hidden, ${vm.vm} first-person view-model pieces`);
// the axe: melee from the camera kills a zombie straight ahead, not one behind
const mel = await page.evaluate(async () => {
  const s = __mfz.ses, W = s.world, P = s.me, c = s.cam;
  W.addItem(P, 'axe', 1); const ax = P.inv.find(i => i.id === 'axe'); P.hotbar[0] = ax.uid; s.select(0); P.sel = 0;
  const f = c.forward(), zA = W.makeZombie(P.x + f[0] * 2.4, P.z + f[1] * 2.4, { state: 'idle', look: 1, type: 'walker' }), zB = W.makeZombie(P.x - f[0] * 2.2, P.z - f[1] * 2.2, { state: 'idle', look: 2, type: 'walker' });
  zA.hp = zB.hp = 1; zA.speed = zB.speed = 0; P.meleeT = 0; P.stamina = 1;
  __mfz.input.btnHit[0] = true; await new Promise(r => setTimeout(r, 120));
  return { front: zA.dead, back: zB.dead, swing: P.swingT };
});
ok(mel.front && !mel.back, `melee from the camera: zombie ahead ${mel.front ? 'hit' : 'missed'}, behind ${mel.back ? 'hit (wrong)' : 'untouched'}`);
await page.waitForTimeout(60); await page.screenshot({ path: '/tmp/fp_axe.png' });
// a gun: shots leave from the eye along the crosshair (looking up at a zombie on a platform would miss with a flat shot)
const gun = await page.evaluate(async () => {
  const s = __mfz.ses, W = s.world, P = s.me, c = s.cam;
  W.addItem(P, 'pistol', 1, { mag: 12 }); W.addItem(P, 'ammo9', 30); const g = P.inv.find(i => i.id === 'pistol'); P.hotbar[1] = g.uid; s.select(1);
  for (const z of W.zombies) z.dead = true;
  const f = c.forward(), z = W.makeZombie(P.x + f[0] * 14, P.z + f[1] * 14, { state: 'idle', look: 3, type: 'walker' }); z.hp = 1; z.speed = 0;
  const d = [z.x - c.eye[0], (z.y || 0) + 2.9 - c.eye[1], z.z - c.eye[2]]; c.pitch = Math.atan2(d[1], Math.hypot(d[0], d[2]));
  await new Promise(r => setTimeout(r, 400)); P.fireCd = 0; P.reloadT = 0;
  __mfz.input.btnHit[0] = true; __mfz.input.btn[0] = true; await new Promise(r => setTimeout(r, 80)); __mfz.input.btn[0] = false;
  await new Promise(r => setTimeout(r, 200));
  return { dead: z.dead, mag: g.mag };
});
ok(gun.dead && gun.mag === 11, `gun fires from the camera along the crosshair (zombie ${gun.dead ? 'hit' : 'missed'}, mag ${gun.mag})`);
await page.evaluate(() => { __mfz.ses.cam.pitch = -0.05; }); await page.waitForTimeout(300); await page.screenshot({ path: '/tmp/fp_gun.png' });
// recoil frame, reload frame, ADS
await page.evaluate(() => { const P = __mfz.ses.me; P.fireCd = 0; __mfz.input.btnHit[0] = true; }); await page.waitForTimeout(40); await page.screenshot({ path: '/tmp/fp_shoot.png' });
await page.evaluate(() => { const P = __mfz.ses.me; P.reloadT = 0; __mfz.ses.me.inv.find(i => i.id === 'pistol').mag = 3; }); await page.keyboard.press('KeyR'); await page.waitForTimeout(450); await page.screenshot({ path: '/tmp/fp_reload.png' });
await page.waitForTimeout(1600);
await page.evaluate(() => { __mfz.input.btn[2] = true; }); await page.waitForTimeout(500);
const ads = await st(); ok(ads.zoom < 0.85, `aiming down sights zooms in (${ads.zoom.toFixed(2)})`);
await page.screenshot({ path: '/tmp/fp_ads.png' }); await page.evaluate(() => { __mfz.input.btn[2] = false; });
// walls: stand 4 units from a building wall, face it and walk into it
const wall = await page.evaluate(async () => {
  const s = __mfz.ses, P = s.me, M = s.M, N = s.nav;
  for (const c of M.colliders) {
    if (c.off || c.y0 > 0 || (c.h || 0) < 6 || c.x1 - c.x0 < 4 || c.z1 - c.z0 < 4) continue;
    const z = (c.z0 + c.z1) / 2;
    if (!N.walkable(c.x0 - 4, z) || !N.walkable(c.x0 - 1.6, z) || !N.walkable(c.x0 - 2.6, z)) continue;
    P.x = c.x0 - 4; P.z = z; P.y = 0; s.cam.yaw = -Math.PI / 2; s.cam.pitch = 0; return { d: 4 };
  }
  return { d: 0 };
});
await page.keyboard.down('KeyW'); await page.waitForTimeout(1500); await page.keyboard.up('KeyW');
const wd = await page.evaluate(() => { const s = __mfz.ses, e = s.cam.eye; let m = 1e9; for (const c of s.M.colliders) { if (c.off) continue; if (c.y0 !== undefined && c.y0 > e[1]) continue; if ((c.h || 0) < e[1] - 0.2 && (c.y0 || 0) <= 0) continue; const dx = Math.max(c.x0 - e[0], 0, e[0] - c.x1), dz = Math.max(c.z0 - e[2], 0, e[2] - c.z1); m = Math.min(m, Math.hypot(dx, dz)); } return m; });
ok(wd > 0.2, `pressed against a wall, the eye stays ${wd.toFixed(2)} from it (near plane 0.2)`);
await page.screenshot({ path: '/tmp/fp_wall.png' });
// ceilings: under an upper floor the eye ducks below it
const ce = await page.evaluate(async () => {
  const s = __mfz.ses, P = s.me, c = { x0: P.x - 3, z0: P.z - 3, x1: P.x + 3, z1: P.z + 3, y0: 2.25, h: 2.4, deck: true, shoot: false, test: true }; s.M.colliders.push(c);
  await new Promise(r => setTimeout(r, 500)); const e = s.cam.eyeNow; s.M.colliders.splice(s.M.colliders.indexOf(c), 1); return e;
});
ok(ce < 2.0, `under an upper floor the eye ducks to ${ce.toFixed(2)} (floor at 2.25)`);
// panels: the inventory frees the cursor, closing it gives the look back
await page.keyboard.press('Tab'); await page.waitForTimeout(250);
const inv = await st(); ok(!inv.fpLook && /menu/.test(inv.cur), 'the suitcase frees the cursor');
await page.screenshot({ path: '/tmp/fp_inv.png' });
await page.keyboard.press('Tab'); await page.waitForTimeout(250); ok((await st()).fpLook, 'closing it gives mouse look back');
await page.keyboard.press('KeyB'); await page.waitForTimeout(250); ok((await st()).fpLook, 'the boarding pass keeps mouse look');
await page.screenshot({ path: '/tmp/fp_pass.png' }); await page.keyboard.press('KeyB');
// build mode: the ghost piece sits where the crosshair meets the ground
await page.evaluate(() => { __mfz.ses.cam.pitch = -0.5; }); await page.keyboard.press('KeyX'); await page.waitForTimeout(300);
const bg = await page.evaluate(() => { const s = __mfz.ses, g = s.build && s.build.g, P = s.me; return g ? { d: Math.hypot(g.x - P.x, g.z - P.z) } : null; });
ok(bg && bg.d > 2 && bg.d < 9, `build ghost placed ahead along the crosshair (${bg && bg.d.toFixed(1)} away)`);
await page.screenshot({ path: '/tmp/fp_build.png' }); await page.keyboard.press('KeyX');
// flashlight and fists
await page.evaluate(() => { const s = __mfz.ses, P = s.me; const fl = P.inv.find(i => i.id === 'flashlight'); if (fl) { P.hotbar[2] = fl.uid; s.select(2); } s.cam.pitch = 0; }); await page.waitForTimeout(300); await page.screenshot({ path: '/tmp/fp_light.png' });
await page.evaluate(() => { const s = __mfz.ses, P = s.me; P.hotbar[5] = null; s.select(5); }); await page.waitForTimeout(300); await page.screenshot({ path: '/tmp/fp_fists.png' });
// saves still work (and carry no camera fields)
const sv = await page.evaluate(() => { __mfz.ses.save(); const d = JSON.parse(localStorage.getItem('sta:save')); return { v: d.v, keys: Object.keys(d).length }; });
ok(sv.v === 3, 'save format unchanged (v3)');
ok(errs.length === 0, 'no console errors ' + JSON.stringify(errs.slice(0, 3)));
console.log(fails ? `FAILED ${fails}` : 'ALL PASSED');
await browser.close();

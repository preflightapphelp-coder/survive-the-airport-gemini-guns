// Build 3e: the first-person view model for Survival: your own arms holding whatever is in your hands (gun, melee
// weapon, tool, light or throwable, or bare fists), with simple shoot, swing, throw and reload animations, a walk bob
// and a little sway as you turn. Everything is placed in the camera's frame and flagged `vm`, so the renderer draws it
// last with its own projection (it never clips into walls).
import { MB } from '../engine/mesh.js';
import { trs, mul, invert } from '../engine/math.js';
import { SKIN, SHIRT, cleanAv } from '../render/avatar.js';
import { WEAPONS } from './defs.js';

const PI = Math.PI;
const lerp = (a, b, k) => a + (b - a) * k;
const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const mix = (p, q, k) => [lerp(p[0], q[0], k), lerp(p[1], q[1], k), lerp(p[2], q[2], k)];

// a matrix at `from` whose local -z points at `to` (scaled so a mesh `len` long along -z reaches it)
export function aimAt(from, to, upHint, len) {
  let fx = to[0] - from[0], fy = to[1] - from[1], fz = to[2] - from[2]; const L = Math.hypot(fx, fy, fz) || 1; fx /= L; fy /= L; fz /= L;
  const zx = -fx, zy = -fy, zz = -fz;
  let xx = upHint[1] * zz - upHint[2] * zy, xy = upHint[2] * zx - upHint[0] * zz, xz = upHint[0] * zy - upHint[1] * zx; const xl = Math.hypot(xx, xy, xz) || 1; xx /= xl; xy /= xl; xz /= xl;
  const yx = zy * xz - zz * xy, yy = zz * xx - zx * xz, yz = zx * xy - zy * xx, s = len ? L / len : 1;
  return [xx, xy, xz, 0, yx, yy, yz, 0, zx * s, zy * s, zz * s, 0, from[0], from[1], from[2], 1];
}
// a first-person forearm in your shirt colour with a cuff and a hand, along -z (1.12 long)
function armMesh(R, av) {
  const m = new MB();
  m.box(0, -0.08, -0.5, 0.14, 0.14, 0.85, SHIRT[av.shirt]); m.box(0, -0.09, -0.93, 0.16, 0.16, 0.06, '#FFFFFF', { emi: 0.1 });
  m.box(0, -0.07, -1.04, 0.11, 0.1, 0.18, SKIN[av.skin]); m.box(0.045, -0.03, -1.0, 0.035, 0.06, 0.13, SKIN[av.skin]);
  return R.mesh(m);
}

export class ViewModel {
  constructor(view) { this.view = view; this.arms = new Map(); this.sway = [0, 0]; this.lastYaw = null; this.lastPitch = 0; this.muzzle = null; this.swapT = 0; this.lastHeld = null; }
  arm(av) {
    const a = cleanAv(av), k = a.shirt + ':' + a.skin;
    if (!this.arms.has(k)) this.arms.set(k, armMesh(this.view.R, a));
    return this.arms.get(k);
  }
  // items for this frame; ses gives the player, what they hold and the camera
  items(ses, cam, dt) {
    const P = ses.me, out = [];
    this.muzzle = null;
    if (!P || P.dead || P.down || !cam.view) return out;
    const Cw = invert(cam.view);
    const C = (p) => [Cw[0] * p[0] + Cw[4] * p[1] + Cw[8] * p[2] + Cw[12], Cw[1] * p[0] + Cw[5] * p[1] + Cw[9] * p[2] + Cw[13], Cw[2] * p[0] + Cw[6] * p[1] + Cw[10] * p[2] + Cw[14]];
    const D = (p) => { const l = Math.hypot(p[0], p[1], p[2]) || 1; return [(Cw[0] * p[0] + Cw[4] * p[1] + Cw[8] * p[2]) / l, (Cw[1] * p[0] + Cw[5] * p[1] + Cw[9] * p[2]) / l, (Cw[2] * p[0] + Cw[6] * p[1] + Cw[10] * p[2]) / l]; };
    const up = [Cw[4], Cw[5], Cw[6]], fwd = [-Cw[8], -Cw[9], -Cw[10]];
    // sway: the hands lag a touch behind quick turns; bob with the walk; drop in when you switch items
    if (this.lastYaw === null) this.lastYaw = cam.yaw;
    let dy = cam.yaw - this.lastYaw; dy = ((dy + PI) % (2 * PI) + 2 * PI) % (2 * PI) - PI;
    const dp = cam.pitch - this.lastPitch; this.lastYaw = cam.yaw; this.lastPitch = cam.pitch;
    const k = Math.min(1, dt * 10);
    this.sway[0] = lerp(this.sway[0], Math.max(-0.08, Math.min(0.08, dy * 1.5)), k); this.sway[1] = lerp(this.sway[1], Math.max(-0.06, Math.min(0.06, -dp * 1.5)), k);
    const hk = ses.heldKind(), heldId = hk.it ? hk.it.uid : 'fists';
    if (heldId !== this.lastHeld) { this.lastHeld = heldId; this.swapT = 0.25; }
    this.swapT = Math.max(0, this.swapT - dt);
    const amt = cam.bobAmt || 0, b = cam.bob || 0;
    const off = [this.sway[0] + Math.cos(b) * 0.025 * amt, this.sway[1] - Math.abs(Math.sin(b)) * 0.03 * amt - this.swapT * 1.6, 0];
    const L = (p) => C([p[0] + off[0], p[1] + off[1], p[2] + off[2]]);
    const armM = this.arm(P.av);
    const arm = (sh, hand) => out.push({ mesh: armM, m: aimAt(sh, hand, up, 1.12), vm: true, shadow: false });
    const shR = L([0.48, -0.55, 0.25]), shL = L([-0.48, -0.55, 0.25]);
    const sprint = P.sprint && (P.moved || 0) > 0.3;
    const swing = (P.swingT || 0) > 0 ? 1 - P.swingT / 0.35 : 0;   // 0 -> 1 over a swing / throw
    const V = this.view;

    if (hk.kind === 'gun') {
      const WD = WEAPONS[hk.D.gun], rec = Math.max(0, P.shotT || 0) / 0.09;
      const rl = P.reloadT > 0 ? Math.sin(Math.min(1, 1 - P.reloadT / (WD.reload || 1.5)) * PI) : 0;
      const ads = !!P.ads && !sprint;
      let g = ads ? [0, -0.135, -0.55] : [0.27, -0.29, -0.7];
      g = [g[0] + (sprint ? 0.12 : 0), g[1] - (sprint ? 0.12 : 0) - rl * 0.28, g[2] + rec * 0.09];
      const G = mul(mul(Cw, trs(g[0] + off[0], g[1] + off[1], g[2] + off[2], PI + (sprint ? 0.55 : 0) - rl * 0.25, -rec * 0.12 + rl * 0.35 + (sprint ? 0.25 : 0), rl * 0.5)), trs(0, 0, 0, 0, 0, 0, 0.4, 0.4, 0.4));
      const P3 = (x, y, z) => [G[0] * x + G[4] * y + G[8] * z + G[12], G[1] * x + G[5] * y + G[9] * z + G[13], G[2] * x + G[6] * y + G[10] * z + G[14]];
      out.push({ mesh: V.guns[hk.D.gun] || V.guns.pistol, m: G, vm: true, shadow: false });
      arm(shR, P3(0, -0.35, -0.05));
      const pistol = WD && (WD.slot === 'side' || hk.D.gun === 'pistol' || hk.D.gun === 'revolver');
      const fore = pistol ? P3(-0.05, -0.45, 0.1) : P3(0, -0.3, 1.15);
      arm(shL, rl > 0.05 ? mix(fore, P3(0, -0.7, 0.35), Math.min(1, rl * 1.6)) : fore);
      this.muzzle = P3(0, 0.05, pistol ? 0.95 : 2.1);
      return out;
    }
    if (hk.kind === 'melee' || hk.kind === 'light' || hk.kind === 'throw') {
      const id = hk.it.id, tm = V.tools && V.tools[id];
      let hand, dir;
      if (hk.kind === 'light') {   // flashlight pointed ahead; a torch held up
        hand = [0.36, -0.34, -0.75]; dir = id === 'torch' ? [0.05, 0.85, -0.5] : [-0.05, 0.08, -1];
      } else if (hk.kind === 'throw') {   // wind up behind the shoulder, then let fly forward
        const back = smooth(0, 0.35, swing) * (1 - smooth(0.35, 0.7, swing)), fly = smooth(0.35, 0.7, swing) * (1 - smooth(0.75, 1, swing));
        hand = mix(mix([0.36, -0.34, -0.72], [0.52, -0.05, -0.3], back), [0.15, -0.12, -1.15], fly); dir = [0.1, 0.6, -0.8];
      } else {   // a swing: up and back to the right, a fast diagonal chop across, then back to rest
        const wind = smooth(0, 0.22, swing) * (1 - smooth(0.22, 0.55, swing)), strike = smooth(0.22, 0.55, swing) * (1 - smooth(0.7, 1, swing));
        hand = mix(mix([0.38, -0.36, -0.72], [0.5, -0.12, -0.55], wind), [-0.12, -0.42, -1.0], strike);
        dir = mix(mix([-0.18, 0.85, -0.45], [0.35, 0.9, 0.15], wind), [-0.55, -0.45, -0.7], strike);
        if (sprint && !swing) { hand = [0.44, -0.46, -0.65]; dir = [-0.05, 0.55, -0.8]; }
      }
      const H = L(hand), d = D(dir);
      arm(shR, H);
      if (tm) {
        const M = aimAt(H, [H[0] - d[0], H[1] - d[1], H[2] - d[2]], fwd, 1);
        out.push({ mesh: tm, m: mul(M, trs(0, 0, 0.5, 0, 0, 0, 0.55, 0.55, 0.55)), vm: true, shadow: false });
      }
      if (hk.kind === 'melee' && /axe|nailbat|golf|crowbar|pipe|spear/.test(id) && !sprint) arm(shL, L(mix([-0.08, -0.44, -0.8], [-0.2, -0.45, -0.95], swing > 0 ? Math.sin(swing * PI) : 0)));
      return out;
    }
    // bare hands (fists, or something you use rather than wield): a punch with the right on a swing
    const jab = swing > 0 ? Math.sin(Math.min(1, swing * 1.6) * PI) : 0;
    arm(shR, L(mix([0.34, -0.36, -0.72], [0.08, -0.2, -1.3], jab)));
    arm(shL, L([-0.34, -0.38, -0.7]));
    return out;
  }
}

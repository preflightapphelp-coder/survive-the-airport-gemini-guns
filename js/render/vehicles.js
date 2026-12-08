// Build 3f: the ground vehicles. Low-poly but properly shaped, built the same way as the aircraft (planes.js): smooth lofted
// bodies instead of stacked boxes, every part touching or overlapping the part it hangs from (tests/vehicleparts.mjs checks).
//   shell    a lofted body: a rounded-rectangle (superellipse) section whose bottom, top and widths follow keys along z,
//            with rounded ends and wheel arches cut out of the sides
//   rbox     a small rounded block (bumpers, rails, roofs, light bars), along z or along x
//   tyre     a tyre with a rim and hub, on an axle along x; axle() puts a pair (or duals) on a rod with a strut to the body
//   decal    flat stripes (chevrons, roller-door slats) just off a face
// Frame: nose toward +z, y up, the vehicle's left side is +x, wheels stand on y = 0. Sizes match the old box models, so the
// map's collision rects and placements are unchanged.
import { MB, hex } from '../engine/mesh.js';
import { surf, revolve, rod, hexa, appendInto } from './planes.js';

const TAU = Math.PI * 2, PI = Math.PI;
const lerp = (a, b, k) => a + (b - a) * k;
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const mix3 = (a, b, k) => [lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k)];
const colOf = (c) => typeof c === 'string' ? [hex(c), 0] : Array.isArray(c[0]) ? [c[0], c[1] || 0] : [c, 0];
const E = (c, emi) => [hex(c), emi];   // an emissive colour

export const VP = {
  tyre: '#1B1C1F', rim: '#B9BEC4', rimDk: '#53585F', hub: '#8E949B', chassis: '#2C2F34', dark: '#3A3D42', grey: '#8E949B',
  chrome: '#CDD2D8', glass: E('#25313E', 0.22), glassLt: E('#3A5068', 0.3), head: E('#FFF3D0', 0.9), tail: E('#D8241C', 0.8),
  amber: E('#FF9A1E', 1.5), blue: E('#2F6BFF', 1.5), red: E('#FF2A1E', 1.5), white: '#F2F3F1',
};

// ------------------------------------------------------------------ primitives
// angles around a superellipse section (exponent e): uniform, plus seams at normalised heights Y and widths X (paint edges)
function secAngles(seg, e, Ys = [], Xs = []) {
  const a = []; for (let j = 0; j < seg; j++) a.push(j / seg * TAU);
  for (const q of Ys) { const s = Math.sign(q) * Math.pow(Math.abs(q), e / 2), t = Math.asin(clamp(s, -1, 1)); a.push(t, PI - t); }
  for (const p of Xs) { const c = Math.sign(p) * Math.pow(Math.abs(p), e / 2), t = Math.acos(clamp(c, -1, 1)); a.push(t, -t); }
  const s = a.map(x => ((x % TAU) + TAU) % TAU).sort((p, q) => p - q), m = [];
  for (const x of s) if (!m.length || x - m[m.length - 1] > 0.003) m.push(x);
  if (TAU - m[m.length - 1] < 0.003) m.pop();
  m.push(m[0] + TAU); return m;
}
// a lofted body. keys [[z, yb, yt, wb, wt], ...] (bottom, top, half width at the bottom and at the top), sorted by z.
// o: e (section roundness), seg, cx, rf / rb (rounding of the front / back end), arches [[z, R, yc]] (cut round over a wheel),
// Y / X (paint seams), zs (extra z samples), col(info) or a colour (info: z, X, Y in -1..1, x, y, cap), capF / capB, axis 'x'
export function shell(g, o) {
  const K = o.keys, z0 = K[0][0], z1 = K[K.length - 1][0], e = o.e || 5, seg = o.seg || 14, cx = o.cx || 0;
  const base = (z) => {
    if (z <= K[0][0]) return K[0].slice(1); if (z >= z1) return K[K.length - 1].slice(1);
    let i = 0; while (K[i + 1][0] < z) i++;
    const f = (z - K[i][0]) / (K[i + 1][0] - K[i][0]); return [1, 2, 3, 4].map(c => lerp(K[i][c], K[i + 1][c], f));
  };
  const lim = (r, H) => Math.max(0, Math.min(r || 0, 0.45 * (H[1] - H[0]), 0.9 * Math.min(H[2], H[3])));
  const rb = lim(o.rb, base(z0)), rf = lim(o.rf, base(z1)), arches = o.arches || [];
  const inset = (u, r) => u >= r ? 0 : r - Math.sqrt(Math.max(0, r * r - (r - u) * (r - u)));
  const prof = (z) => {
    let [yb, yt, wb, wt] = base(z);
    for (const [zw, R, yc] of arches) { const d = Math.abs(z - zw); if (d <= R) yb = Math.max(yb, yc + Math.sqrt(R * R - d * d)); }
    yb = Math.min(yb, yt - 0.03);
    const d = Math.max(inset(z - z0, rb), inset(z1 - z, rf)), dy = Math.min(d, (yt - yb) * 0.49);
    return [yb + dy, yt - dy, Math.max(0.01, wb - d), Math.max(0.01, wt - d)];
  };
  const se = (t) => { const c = Math.cos(t), s = Math.sin(t); return [Math.sign(c) * Math.pow(Math.abs(c), 2 / e), Math.sign(s) * Math.pow(Math.abs(s), 2 / e)]; };
  const map = o.axis === 'x' ? (p) => [p[2], p[1], p[0]] : (p) => p;
  const loc = (z, t) => { const [yb, yt, wb, wt] = prof(z), [X, Y] = se(t), w = lerp(wb, wt, (Y + 1) / 2); return [cx + w * X, (yb + yt) / 2 + (yt - yb) / 2 * Y, z]; };
  const F = (z, t) => map(loc(z, t));
  // z samples: the keys, subdivisions, the rounded ends, round each wheel arch
  const zs = [z0, z1, ...K.map(k => k[0]), ...(o.zs || [])], nz = o.nz || 2, rs = o.rs || 3;
  for (let i = 0; i < K.length - 1; i++) for (let j = 1; j < nz; j++) zs.push(lerp(K[i][0], K[i + 1][0], j / nz));
  for (let j = 1; j <= rs; j++) { const u = 1 - Math.cos(j / rs * PI / 2); zs.push(z0 + rb * u, z1 - rf * u); }
  for (const [zw, R] of arches) { const na = o.na || 8; for (let j = 0; j <= na; j++) zs.push(zw + R * Math.cos(j / na * PI)); zs.push(zw - R - 0.012, zw + R + 0.012); }
  const zl = [...new Set(zs.filter(z => z >= z0 && z <= z1).map(z => +z.toFixed(5)))].sort((a, b) => a - b), Z = [];
  for (const z of zl) if (!Z.length || z - Z[Z.length - 1] > 0.004) Z.push(z);
  if (Z[Z.length - 1] < z1) Z[Z.length - 1] = z1;
  const ths = secAngles(seg, e, o.Y, o.X);
  const cf = typeof o.col === 'function' ? o.col : () => o.col;
  const centre = (z) => { const [yb, yt] = prof(z); return [cx, (yb + yt) / 2, z]; };
  surf(g, F, Z, ths, (z, t) => { const [X, Y] = se(t), p = loc(z, t); return cf({ z, X, Y, x: p[0], y: p[1] }); },
    { ref: (p, z) => sub(p, map(centre(z))), probe: [Z[Math.floor(Z.length / 2)], 0.35] });
  for (const [z, dir, c] of [[z0, -1, o.capB], [z1, 1, o.capF]]) {
    if (c === false) continue;
    const C = map(centre(z));
    surf(g, (k, t) => mix3(C, F(z, t), k), o.capRings || [0, 1], ths, (k, t) => {
      if (c !== undefined) return typeof c === 'function' ? c(k, t) : c;
      const [X, Y] = se(t), p = loc(z, t); return cf({ z, X: X * k, Y: Y * k, x: lerp(cx, p[0], k), y: lerp(centre(z)[1], p[1], k), cap: dir });
    }, { ref: () => map([0, 0, dir]), probe: [0.5, ths[1] * 0.5 + ths[2] * 0.5] });
  }
  return { F, prof, se };
}
// a rounded block between two corners, long along z (or along x with o.axis = 'x'); r is the edge rounding
export function rbox(g, x0, y0, z0, x1, y1, z1, col, o = {}) {
  const ax = o.axis === 'x', [a0, a1, b0, b1] = ax ? [x0, x1, z0, z1] : [z0, z1, x0, x1], hw = (b1 - b0) / 2;
  const r = o.r ?? Math.min(0.06, hw * 0.4, (y1 - y0) * 0.4, (a1 - a0) * 0.4);
  return shell(g, { keys: [[a0, y0, y1, hw, o.top ?? hw], [a1, y0, y1, hw, o.top ?? hw]], cx: (b0 + b1) / 2, e: o.e || 8, seg: o.seg || 8, rf: r, rb: r, rs: o.rs || 1, nz: 1, col, axis: o.axis, Y: o.Y, X: o.X, zs: o.zs, capF: o.capF, capB: o.capB });
}
// a sharp block (small details: lamps, plates)
export function bx(g, x0, y0, z0, x1, y1, z1, col) {
  const [c, emi] = colOf(col);
  hexa(g, [[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0], [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], c, emi);
}
// a straight square-section beam between two points (booms, scissor arms)
export function beam(g, a, b, w, h, col) {
  const k = norm(sub(b, a)), e1 = Math.abs(k[1]) > 0.95 ? [1, 0, 0] : norm(cross([0, 1, 0], k)), e2 = cross(k, e1);
  const C = (p) => [add(add(p, mul(e1, -w / 2)), mul(e2, -h / 2)), add(add(p, mul(e1, w / 2)), mul(e2, -h / 2)), add(add(p, mul(e1, w / 2)), mul(e2, h / 2)), add(add(p, mul(e1, -w / 2)), mul(e2, h / 2))];
  const [c, emi] = colOf(col); hexa(g, [...C(a), ...C(b)], c, emi);
}
// a tyre on an axle along x: centre (x, y, z), radius r, width w; side +1 = its outer face looks toward +x
export function tyre(g, x, y, z, r, w, side, o = {}) {
  const rim = o.rim || VP.rim, hub = o.hub || VP.hub;
  const pts = o.lean ? [[0, r], [w, r], [w, r * 0.66], [w - 0.05, 0]]
    : [[0, r * 0.55], [0, r * 0.94], [w * 0.12, r], [w * 0.88, r], [w, r * 0.94], [w, r * 0.68], [w - 0.02, r * 0.63], [w - 0.07, r * 0.2], [w - 0.05, 0]];
  const cols = o.lean ? [VP.tyre, VP.tyre, rim] : [VP.tyre, VP.tyre, VP.tyre, VP.tyre, VP.tyre, rim, rim, hub];
  revolve(g, [x - side * w / 2, y, z], [side, 0, 0], pts, (i) => cols[i] || VP.tyre, { seg: o.seg || 14 });
}
// a pair of wheels (or duals) on a rod, with struts from the rod up into the body at x = sx (each), to height `to`
export function axle(g, z, r, xo, w, to, o = {}) {
  const sets = o.dual ? [xo - w / 2, xo - w * 1.5 - 0.03] : [xo - w / 2];
  for (const s of [1, -1]) for (const xc of sets) tyre(g, s * xc, r, z, r, w, s, o);
  const xi = xo - 0.06;   // into the hub of the outer tyre
  rod(g, [-xi, r, z], [xi, r, z], Math.max(0.035, r * 0.12), VP.chassis, { seg: 6 });
  for (const sx of (o.sx || [0])) rod(g, [sx, r, z], [sx, to, z], Math.max(0.04, r * 0.14), VP.chassis, { seg: 6 });
}
// flat stripes on a rectangle centred at c, spanned by unit vectors u (width w) and v (height h), facing n; the stripe lines
// run along v tilted by `slant` (x = i * sw + slant * y); colours alternate
export function decal(g, c, u, v, w, h, sw, slant, cols) {
  const n = norm(cross(u, v));
  const clip = (poly, a, b, s) => {   // keep the side where s * (x - slant*y - b) <= 0 ... a half-plane a*x + b*y <= s
    const out = [], f = (p) => a[0] * p[0] + a[1] * p[1] - s;
    for (let i = 0; i < poly.length; i++) {
      const P = poly[i], Q = poly[(i + 1) % poly.length], fp = f(P), fq = f(Q);
      if (fp <= 0) out.push(P);
      if ((fp < 0 && fq > 0) || (fp > 0 && fq < 0)) { const t = fp / (fp - fq); out.push([lerp(P[0], Q[0], t), lerp(P[1], Q[1], t)]); }
    }
    return out;
  };
  const rect = [[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]], ext = w / 2 + Math.abs(slant) * h / 2;
  for (let i = Math.floor(-ext / sw) - 1; i <= Math.ceil(ext / sw); i++) {
    let p = clip(rect, [-1, slant], null, -i * sw); p = clip(p, [1, -slant], null, (i + 1) * sw);
    if (p.length < 3) continue;
    const [col, emi] = colOf(cols[((i % cols.length) + cols.length) % cols.length]);
    const W = (q) => add(add(c, mul(u, q[0])), mul(v, q[1]));
    for (let k = 1; k < p.length - 1; k++) {
      const A = W(p[0]), B = W(p[k]), C = W(p[k + 1]);
      g.p.push(...A, ...B, ...C); for (let j = 0; j < 3; j++) { g.n.push(...n); g.c.push(...col); g.e.push(emi); }
    }
  }
}
// a rotating beacon (dome) standing on y
export function beacon(g, x, y, z, r, h, col) {
  revolve(g, [x, y - 0.02, z], [0, 1, 0], [[0, 0], [0, r * 1.15], [h * 0.22, r * 1.15], [h * 0.25, r], [h * 0.75, r], [h, 0]], (i) => i < 2 ? VP.dark : col, { seg: 10 });
}
// a mirror on an arm out of the body side at (x, y, z), side s
function mirror(g, x, y, z, s, reach = 0.2, col = VP.dark) {
  rod(g, [x - s * 0.06, y, z], [x + s * reach, y + 0.04, z + 0.05], 0.025, col, { seg: 5 });
  rbox(g, Math.min(x + s * (reach - 0.05), x + s * (reach + 0.05)), y - 0.18, z - 0.02, Math.max(x + s * (reach - 0.05), x + s * (reach + 0.05)), y + 0.3, z + 0.1, col, { r: 0.025, seg: 8 });
}
// a pair of lamps (head or tail) on an end face at z, at |x| from x0 to x1, y0 to y1; dz is how far they reach in
function lamps(g, x0, x1, y0, y1, z, dz, col) {
  for (const s of [1, -1]) bx(g, s * x0, y0, Math.min(z, z + dz), s * x1, y1, Math.max(z, z + dz), col);
}

// ------------------------------------------------------------------ a cab-over truck cab (fuel truck, de-icer, catering truck)
// z0..z1 along z, half width w, bottom yb, beltline belt, roof top; the front axle at az (radius R)
function cabover(g, o) {
  const { z0, z1, w, yb, belt, top, az, R, col } = o, band = o.band;
  const lowCol = (i) => i.Y < -0.62 ? VP.dark : band && i.Y > -0.05 && i.Y < 0.2 ? band : col;
  shell(g, { keys: [[z0, yb, belt, w, w], [z1 - 0.06, yb, belt, w, w * 0.99], [z1, yb + 0.08, belt - 0.04, w - 0.03, w - 0.04]], e: 5, seg: 14, rf: 0.14, rb: 0.05,
    arches: [[az, R + 0.08, R]], Y: [-0.62, ...(band ? [-0.05, 0.2] : [])], col: lowCol });
  const zw0 = z1 - 1.0, zw1 = z1 - 0.14;
  shell(g, { keys: [[z0 + 0.04, belt - 0.06, top, w - 0.02, w - 0.1], [z1 - 0.28, belt - 0.06, top, w - 0.02, w - 0.1], [z1 - 0.02, belt - 0.06, top - 0.2, w - 0.03, w - 0.12]],
    e: 4, seg: 14, rf: 0.11, rb: 0.06, Y: [-0.55, 0.55], zs: [zw0, zw1],
    col: (i) => i.cap ? col : (Math.abs(i.X) > 0.5 && i.Y > -0.55 && i.Y < 0.55 && i.z > zw0 && i.z < zw1) ? VP.glass : col });
  // windshield, grille, lamps, bumper, mirrors, roof beacon
  bx(g, -(w - 0.2), belt + 0.08, z1 - 0.06, w - 0.2, top - 0.34, z1 + 0.006, VP.glass);
  bx(g, -(w - 0.42), yb + 0.36, z1 - 0.05, w - 0.42, belt - 0.16, z1 + 0.012, '#4A4F56');
  for (let k = 0; k < 3; k++) bx(g, -(w - 0.46), yb + 0.44 + k * 0.17, z1, w - 0.46, yb + 0.5 + k * 0.17, z1 + 0.02, VP.dark);
  lamps(g, w - 0.38, w - 0.1, yb + 0.22, yb + 0.38, z1 - 0.12, 0.13, VP.head);
  rbox(g, -w + 0.02, yb - 0.08, z1 - 0.16, w - 0.02, yb + 0.2, z1 + 0.07, VP.dark, { r: 0.05 });
  for (const s of [1, -1]) mirror(g, s * (w - 0.04), belt + 0.4, z1 - 0.2, s, 0.18);
  beacon(g, 0, top - 0.015, z0 + 0.5, 0.11, 0.22, VP.amber);
}

// ------------------------------------------------------------------ the vehicles
// ops truck: a red airport-security pickup (single cab, checkered hood, light bar with an AIRPORT SECURITY sign)
function ops(g) {
  const red = '#C42A2A', yel = '#F2C230', blk = '#1E1F22', R = 0.46, zf = 1.55, zr = -1.6;
  const checker = (i) => ((Math.floor((i.z - 1.06) / 0.3) + Math.floor((i.x + 1.2) / 0.3)) % 2) ? blk : yel;
  // front body (hood and the cab's lower half)
  shell(g, { keys: [[-0.56, 0.55, 1.33, 1.05, 1.0], [1.0, 0.55, 1.33, 1.05, 1.0], [2.15, 0.55, 1.24, 1.04, 0.98], [2.5, 0.6, 1.08, 1.0, 0.94]], e: 5, seg: 16,
    rf: 0.2, rb: 0.04, arches: [[zf, R + 0.1, R]], Y: [-0.6, 0.62], X: [-0.6, -0.3, 0, 0.3, 0.6], zs: [1.06, 1.36, 1.66, 1.96, 2.26],
    col: (i) => i.Y < -0.6 ? '#2E2F33' : (i.Y > 0.62 && i.z > 1.06 && !i.cap) ? checker(i) : red });
  // cab top: windshield, side windows, roof
  shell(g, { keys: [[-0.52, 1.28, 2.03, 0.99, 0.9], [0.22, 1.28, 2.06, 0.99, 0.9], [1.02, 1.28, 1.36, 0.99, 0.94]], e: 4, seg: 14, rf: 0.04, rb: 0.06,
    Y: [-0.72, 0.6], zs: [-0.36, 0.3, 0.82, 0.92],
    col: (i) => i.cap ? red : (i.z > 0.3 && Math.abs(i.X) < 0.86) ? VP.glass : (Math.abs(i.X) > 0.55 && i.Y > -0.72 && i.Y < 0.6 && i.z > -0.36 && i.z < 0.82) ? VP.glass : red });
  bx(g, -0.66, 1.42, -0.57, 0.66, 1.86, -0.5, VP.glass);   // rear window
  // bed: floor body, side walls, tailgate, bumper, tail lamps
  shell(g, { keys: [[-2.5, 0.55, 1.1, 1.04, 1.04], [-0.54, 0.55, 1.1, 1.04, 1.04]], e: 6, seg: 14, rb: 0.08, rf: 0.02, arches: [[zr, R + 0.1, R]], Y: [0.82, -0.6],
    col: (i) => i.Y > 0.82 && !i.cap ? '#2B2D31' : i.Y < -0.6 ? '#2E2F33' : red });
  for (const s of [1, -1]) rbox(g, s > 0 ? 0.92 : -1.04, 1.04, -2.48, s > 0 ? 1.04 : -0.92, 1.42, -0.5, red, { r: 0.04 });
  rbox(g, -1.0, 1.04, -2.5, 1.0, 1.38, -2.39, red, { axis: 'x', r: 0.04 });
  rbox(g, -1.0, 0.47, -2.58, 1.0, 0.7, -2.36, '#9EA4AB', { axis: 'x', r: 0.05 });
  for (const s of [1, -1]) bx(g, s * 0.9, 1.1, -2.53, s * 1.03, 1.38, -2.44, VP.tail);
  // front: grille with a chrome bar, headlamps, bumper, fog lamps
  bx(g, -0.5, 0.78, 2.4, 0.5, 1.04, 2.505, '#1C1D20'); bx(g, -0.5, 0.88, 2.44, 0.5, 0.93, 2.52, VP.chrome);
  lamps(g, 0.55, 0.93, 0.84, 1.02, 2.36, 0.13, VP.head);
  rbox(g, -1.0, 0.45, 2.3, 1.0, 0.78, 2.58, red, { axis: 'x', r: 0.08 });
  bx(g, -0.6, 0.5, 2.5, 0.6, 0.62, 2.6, '#1C1D20'); lamps(g, 0.66, 0.82, 0.52, 0.62, 2.52, 0.06, VP.head);
  // light bar on the roof: blue ends, the sign in the middle, an orange beacon on top
  rbox(g, -0.86, 2.0, -0.1, 0.86, 2.18, 0.24, '#33363C', { axis: 'x', r: 0.04 });
  for (const s of [1, -1]) rbox(g, s > 0 ? 0.52 : -0.86, 2.12, -0.06, s > 0 ? 0.86 : -0.52, 2.34, 0.2, VP.blue, { axis: 'x', r: 0.06 });
  rbox(g, -0.52, 2.14, -0.02, 0.52, 2.52, 0.16, E('#F4F5F6', 0.45), { axis: 'x', r: 0.03 });
  for (const [y, w] of [[2.38, 0.3], [2.24, 0.36]]) bx(g, -w, y, 0.155, w, y + 0.08, 0.175, '#1E1F22');
  beacon(g, 0, 2.52, 0.07, 0.07, 0.14, VP.amber);
  for (const s of [1, -1]) mirror(g, s * 0.97, 1.5, 0.86, s, 0.18);
  axle(g, zf, R, 1.06, 0.3, 1.12, { sx: [0] }); axle(g, zr, R, 1.06, 0.3, 1.07, { sx: [0] });
}

// fuel truck: a white cab-over tractor with a Jet A-1 tank semi-trailer
function fuel(g) {
  const R = 0.5, w = 1.15, white = '#F2F3F1';
  cabover(g, { z0: 1.62, z1: 3.06, w, yb: 0.62, belt: 1.55, top: 2.6, az: 2.38, R, col: white, band: '#2C7C8C' });
  // chassis rails, the deck over the drive wheels, the fifth wheel
  for (const s of [1, -1]) rbox(g, s * 0.3, 0.55, 0.0, s * 0.48, 1.0, 1.9, VP.chassis, { r: 0.03 });
  rbox(g, -1.12, 0.97, 0.12, 1.12, 1.05, 1.64, '#3A3D42', { r: 0.03 });
  rbox(g, -0.55, 1.0, 0.38, 0.55, 1.12, 1.02, VP.chassis, { r: 0.03 });
  // the tank: an elliptical barrel with dished ends on the trailer frame
  shell(g, { keys: [[-3.32, 1.08, 2.52, 1.15, 1.1], [1.15, 1.08, 2.52, 1.15, 1.1]], e: 2.5, seg: 20, rf: 0.42, rb: 0.42, rs: 4, Y: [-0.5, -0.36],
    col: (i) => i.Y > -0.5 && i.Y < -0.36 && !i.cap ? '#2C7C8C' : '#F4F4F2' });
  for (const s of [1, -1]) rbox(g, s * 0.55, 0.72, -3.3, s * 0.72, 1.14, 0.9, VP.chassis, { r: 0.03 });
  rbox(g, -1.0, 0.64, -1.35, 1.0, 1.14, -0.25, '#9EA4AB', { r: 0.05 });   // pump and hose cabinet between the axles
  bx(g, -0.98, 0.78, -1.36, 0.98, 1.0, -1.34, VP.dark);
  // placards: a red diamond and a black JET A-1 plate on each side and on the back
  for (const s of [1, -1]) {
    const x = s * 1.12, d = 0.17; hexa(g, [[x, 1.95 - d, -0.9], [x, 1.95, -0.9 + d], [x, 1.95 + d, -0.9], [x, 1.95, -0.9 - d], [x + s * 0.06, 1.95 - d, -0.9], [x + s * 0.06, 1.95, -0.9 + d], [x + s * 0.06, 1.95 + d, -0.9], [x + s * 0.06, 1.95, -0.9 - d]].map(p => [p[0] - s * 0.02, p[1], p[2]]), hex('#D32A22'), 0);
    bx(g, x - s * 0.03, 2.02, -1.95, x + s * 0.04, 2.2, -1.25, '#1E1F22');
  }
  // the walkway and hand rail on top, the ladder at the back
  rbox(g, -0.36, 2.46, -2.9, 0.36, 2.55, 0.75, '#A4AAB1', { r: 0.02 });
  for (const s of [1, -1]) { for (let k = 0; k < 4; k++) { const z = -2.8 + k * 1.15; rod(g, [s * 0.33, 2.5, z], [s * 0.33, 2.86, z], 0.025, '#B5BBC2', { seg: 5 }); } rod(g, [s * 0.33, 2.86, -2.84], [s * 0.33, 2.86, 0.66], 0.025, '#B5BBC2', { seg: 5 }); }
  // underrun bar with tail lamps, ladder up the back
  rbox(g, -1.0, 0.45, -3.42, 1.0, 0.66, -3.28, '#3A3D42', { axis: 'x', r: 0.04 });
  for (const s of [1, -1]) { rod(g, [s * 0.62, 0.6, -3.35], [s * 0.62, 1.0, -3.2], 0.04, VP.chassis, { seg: 5 }); bx(g, s * 0.7, 0.5, -3.45, s * 0.95, 0.62, -3.41, VP.tail); }
  for (const s of [1, -1]) rod(g, [s * 0.22, 0.62, -3.34], [s * 0.22, 2.05, -3.34], 0.035, '#B5BBC2', { seg: 5 });
  for (let k = 0; k < 5; k++) rod(g, [-0.22, 0.95 + k * 0.26, -3.34], [0.22, 0.95 + k * 0.26, -3.34], 0.022, '#B5BBC2', { seg: 5 });
  axle(g, 2.38, R, 1.15, 0.32, 1.16);
  axle(g, 0.78, R, 1.15, 0.27, 0.8, { dual: true, sx: [0.39, -0.39] });
  for (const z of [-1.95, -2.95]) axle(g, z, R, 1.15, 0.27, 0.9, { dual: true, sx: [0.63, -0.63] });
}

// snow plow: an orange Unimog with a tipper body and a yellow plow blade on a push frame
function plow(g) {
  const or = '#E8731C', R = 0.6, zf = 1.75, zr = -1.35, w = 1.1;
  // frame rails and the blade mount
  for (const s of [1, -1]) rbox(g, s * 0.34, 0.72, -2.6, s * 0.54, 1.06, 2.62, VP.chassis, { r: 0.03 });
  rbox(g, -0.72, 0.56, 2.44, 0.72, 1.14, 2.72, VP.dark, { axis: 'x', r: 0.05 });
  // cab: short bonnet, tall glasshouse
  shell(g, { keys: [[0.9, 0.95, 1.62, w, w], [2.12, 0.95, 1.62, w, w * 0.98], [2.56, 0.98, 1.4, w - 0.04, w - 0.08]], e: 5, seg: 14, rf: 0.16, rb: 0.05,
    arches: [[zf, R + 0.12, R]], Y: [-0.58], col: (i) => i.Y < -0.58 ? '#3A3D42' : or });
  shell(g, { keys: [[0.94, 1.56, 2.56, w - 0.02, w - 0.1], [1.95, 1.56, 2.56, w - 0.02, w - 0.1], [2.18, 1.56, 2.42, w - 0.03, w - 0.12]], e: 4, seg: 14, rf: 0.1, rb: 0.06,
    Y: [-0.68, 0.68], zs: [1.05, 2.05, 1.52, 1.6],
    col: (i) => i.cap ? or : (Math.abs(i.X) > 0.5 && i.Y > -0.68 && i.Y < 0.68 && i.z > 1.05 && i.z < 2.05 && !(i.z > 1.52 && i.z < 1.6)) ? VP.glass : or });
  bx(g, -0.92, 1.7, 2.15, 0.92, 2.25, 2.19, VP.glass);
  lamps(g, 0.62, 0.95, 1.1, 1.26, 2.46, 0.12, VP.head);
  bx(g, -0.45, 1.06, 2.5, 0.45, 1.3, 2.57, '#2A2C30');
  // tipper body on its subframe, red/white chevrons on the tailgate
  rbox(g, -0.62, 0.98, -2.62, 0.62, 1.2, 0.72, VP.chassis, { r: 0.03 });
  shell(g, { keys: [[-2.66, 1.16, 2.12, 1.14, 1.14], [0.74, 1.16, 2.12, 1.14, 1.14]], e: 8, seg: 12, rf: 0.05, rb: 0.05, arches: [[zr, R + 0.14, R]], Y: [0.86],
    col: (i) => i.Y > 0.86 && !i.cap ? '#8B7B62' : or });
  decal(g, [0, 1.86, -2.672], [-1, 0, 0], [0, 1, 0], 2.0, 0.42, 0.22, 0.9, ['#D92E2A', '#F5F5F2']);
  for (const s of [1, -1]) bx(g, s * 0.78, 1.2, -2.7, s * 1.05, 1.36, -2.64, VP.tail);
  // light bar with two beacons and three lamps on the cab roof
  rbox(g, -0.95, 2.54, 1.5, 0.95, 2.64, 1.72, '#D0D3D7', { axis: 'x', r: 0.03 });
  for (const s of [1, -1]) beacon(g, s * 0.78, 2.64, 1.61, 0.09, 0.2, VP.amber);
  for (const x of [-0.35, 0, 0.35]) rbox(g, x - 0.1, 2.62, 1.52, x + 0.1, 2.8, 1.7, E('#F4F2E6', 0.7), { r: 0.04 });
  for (const s of [1, -1]) mirror(g, s * 1.07, 2.05, 2.05, s, 0.2);
  // the blade: a curved moldboard angled a little, a dark cutting edge, ribs and push arms to the mount, a ram in the middle
  const bz = (x, v) => 3.46 + 0.3 * (2 * v - 1) * (2 * v - 1) + 0.06 * x, by = (v) => 0.22 + 1.18 * v, T = 0.08;
  const B = (u, v, d) => [u, by(v), bz(u, v) - d];
  const bcol = (u, v) => v < 0.1 ? '#3A3D42' : (Math.abs(u) > 1.95 && v > 0.45) ? ((Math.floor((u * 3 + v * 3) * 1.4) % 2) ? '#D92E2A' : '#F5F5F2') : '#F2C21B';
  const us = [-2.25, -1.95, ...Array.from({ length: 9 }, (_, i) => -1.6 + i * 0.4), 1.95, 2.25], vs = [0, 0.1, 0.25, 0.45, 0.6, 0.75, 0.88, 1];
  surf(g, (u, v) => B(u, v, 0), us, vs, (u, v) => bcol(u, v), { ref: () => [0, 0, 1], probe: [0, 0.5] });
  surf(g, (u, v) => B(u, v, T), us, vs, () => '#D6A812', { ref: () => [0, 0, -1], probe: [0, 0.5] });
  for (const v of [0, 1]) surf(g, (u, k) => B(u, v, k * T), us, [0, 1], () => '#D6A812', { ref: () => [0, v ? 1 : -1, 0], probe: [0, 0.5] });
  for (const u of [-2.25, 2.25]) surf(g, (v, k) => B(u, v, k * T), vs, [0, 1], () => '#D6A812', { ref: () => [Math.sign(u), 0, 0], probe: [0.5, 0.5] });
  for (const x of [-1.2, 0, 1.2]) { const z = bz(x, 0.5) - T; rbox(g, x - 0.08, 0.32, z - 0.22, x + 0.08, 1.3, z + 0.04, '#C99D10', { r: 0.03 }); }
  for (const s of [1, -1]) rod(g, [s * 0.5, 0.82, 2.6], [s * 1.2, 0.78, bz(s * 1.2, 0.5) - T - 0.1], 0.07, VP.dark, { seg: 6 });
  rod(g, [0, 1.0, 2.66], [0, 0.95, bz(0, 0.5) - T - 0.1], 0.05, VP.chrome, { seg: 6 });
  axle(g, zf, R, 1.15, 0.36, 1.42, { rim: VP.rimDk, hub: '#2E3136' }); axle(g, zr, R, 1.15, 0.36, 1.1, { rim: VP.rimDk, hub: '#2E3136', sx: [0.44, -0.44] });
}

// baggage tractor: a small white tug with an open cab and a roof, towing two baggage dollies
function dolly(g, z0, z1, hitchZ, bags) {
  rbox(g, -0.9, 0.55, z0, 0.9, 0.7, z1, '#7E8790', { r: 0.04 });
  for (const s of [1, -1]) rbox(g, s > 0 ? 0.82 : -0.9, 0.68, z0 + 0.02, s > 0 ? 0.9 : -0.82, 0.98, z1 - 0.02, '#9AA2AB', { r: 0.02 });
  for (const [x0, x1, za, zb, h, c] of bags) rbox(g, x0, 0.68, za, x1, 0.68 + h, zb, c, { r: 0.06 });
  rod(g, [0, 0.62, z1 - 0.1], [0, 0.5, hitchZ], 0.045, VP.dark, { seg: 6 });
  for (const z of [z0 + 0.45, z1 - 0.45]) axle(g, z, 0.28, 0.9, 0.16, 0.6, { lean: true });
}
function bag(g) {
  const white = '#F1F2F0', R = 0.38;
  shell(g, { keys: [[1.15, 0.3, 1.0, 0.92, 0.92], [2.3, 0.3, 1.0, 0.9, 0.88], [2.98, 0.32, 0.86, 0.86, 0.82], [3.18, 0.38, 0.72, 0.8, 0.76]], e: 5, seg: 14, rf: 0.14, rb: 0.06,
    arches: [[1.65, R + 0.07, R], [2.75, R + 0.07, R]], Y: [-0.55], col: (i) => i.Y < -0.55 ? '#55595F' : white });
  bx(g, -0.5, 0.42, 3.12, 0.5, 0.6, 3.21, VP.dark); lamps(g, 0.5, 0.7, 0.55, 0.68, 3.06, 0.12, VP.head);
  // cab: posts, roof, windshield, seat and wheel, the red/white panel at the back
  for (const [x, z] of [[0.8, 2.24], [-0.8, 2.24], [0.8, 1.2], [-0.8, 1.2]]) rbox(g, x - 0.05, 0.95, z - 0.05, x + 0.05, 2.02, z + 0.05, white, { r: 0.02, seg: 8 });
  rbox(g, -0.9, 1.97, 1.1, 0.9, 2.1, 2.36, white, { r: 0.04 });
  bx(g, -0.76, 1.08, 2.21, 0.76, 1.94, 2.25, VP.glassLt);
  rbox(g, -0.34, 0.98, 1.25, 0.34, 1.32, 1.62, '#2C2E33', { r: 0.05 }); rbox(g, -0.34, 1.25, 1.22, 0.34, 1.78, 1.36, '#2C2E33', { r: 0.05 });
  rod(g, [0, 1.0, 2.12], [0, 1.48, 1.86], 0.03, VP.dark, { seg: 5 });
  revolve(g, [0, 1.48, 1.86], [0, 0.5, -0.27], [[0, 0], [0, 0.17], [0.03, 0.17], [0.03, 0]], () => VP.dark, { seg: 10 });
  decal(g, [-0.62, 1.8, 1.136], [-1, 0, 0], [0, 1, 0], 0.36, 0.3, 0.12, 0, ['#D92E2A', '#F5F5F2']);
  bx(g, -0.8, 1.64, 1.143, -0.44, 1.96, 1.151, '#F5F5F2');
  beacon(g, 0.55, 2.09, 1.4, 0.07, 0.14, VP.amber);
  rbox(g, -0.16, 0.38, 0.95, 0.16, 0.6, 1.2, VP.dark, { r: 0.03 });   // tow hitch
  axle(g, 1.65, R, 0.94, 0.24, 0.85); axle(g, 2.75, R, 0.94, 0.24, 0.85);
  dolly(g, -1.38, 0.78, 1.05, [[-0.75, 0.05, -1.25, -0.35, 0.52, '#C08A52'], [0.12, 0.78, -1.1, -0.1, 0.44, '#2F4F7A'], [-0.7, 0.2, -0.2, 0.62, 0.6, '#B07A45'], [0.28, 0.76, 0.05, 0.65, 0.38, '#6E2E2A']]);
  dolly(g, -4.25, -2.05, -1.3, [[-0.72, 0.1, -4.1, -3.1, 0.5, '#3F5A3A'], [0.2, 0.78, -3.9, -3.1, 0.62, '#CF9A60'], [-0.6, 0.6, -2.95, -2.25, 0.42, '#59606B']]);
}

// pushback tug: a low white TLD-style tug with grey decks, a glass cab on the rear left corner and a chevron bumper
function tug(g) {
  const white = '#F1F2F0', deck = '#4F545C', R = 0.4;
  shell(g, { keys: [[-2.1, 0.28, 1.05, 1.25, 1.2], [1.45, 0.28, 1.05, 1.25, 1.2], [2.44, 0.28, 0.8, 1.22, 1.16]], e: 6, seg: 16, rf: 0.1, rb: 0.1,
    arches: [[1.35, R + 0.06, R], [-1.35, R + 0.06, R]], Y: [0.72, -0.62], col: (i) => i.Y > 0.72 && !i.cap ? deck : i.Y < -0.62 ? '#3A3D42' : white });
  // the raised spine with its sloping nose, vents and the tow pin
  shell(g, { keys: [[-0.6, 0.96, 1.2, 0.4, 0.36], [1.4, 0.96, 1.2, 0.4, 0.36], [2.3, 0.7, 0.92, 0.38, 0.34]], e: 6, seg: 12, rf: 0.05, rb: 0.05, col: '#A9AFB7' });
  for (let k = 0; k < 4; k++) bx(g, -0.28, 1.19, 0.2 + k * 0.18, 0.28, 1.215, 0.28 + k * 0.18, '#6B7077');
  rbox(g, -0.22, 0.42, 2.38, 0.22, 0.7, 2.6, '#8E949B', { r: 0.04 });
  decal(g, [0, 0.52, 2.448], [1, 0, 0], [0, 1, 0], 2.3, 0.42, 0.16, 0.6, ['#F2C21B', '#1E1F22']);
  for (const s of [1, -1]) bx(g, s * 0.95, 0.52, 2.38, s * 1.12, 0.62, 2.46, VP.tail);
  // the glass cab on the rear left, its white roof and a beacon; a yellow tool box on the right deck
  shell(g, { keys: [[-2.04, 0.98, 2.12, 0.5, 0.48], [-0.6, 0.98, 2.12, 0.5, 0.48]], cx: 0.73, e: 6, seg: 12, rf: 0.05, rb: 0.05, Y: [-0.72], zs: [-1.98, -0.66],
    col: (i) => i.cap ? VP.glass : (i.Y < -0.72 || i.z < -1.98 || i.z > -0.66) ? white : VP.glass });
  rbox(g, 0.2, 2.08, -2.1, 1.26, 2.2, -0.54, white, { r: 0.04 });
  beacon(g, 0.73, 2.19, -1.0, 0.08, 0.16, VP.amber);
  rbox(g, -1.1, 1.0, -0.1, -0.55, 1.26, 0.7, '#F2C21B', { r: 0.08 });
  for (const s of [1, -1]) mirror(g, s > 0 ? 1.22 : 0.24, 1.7, -0.62, s, 0.12);
  axle(g, 1.35, R, 1.2, 0.3, 0.96, { sx: [0.6, -0.6] }); axle(g, -1.35, R, 1.2, 0.3, 0.96, { sx: [0.6, -0.6] });
}

// de-icing truck: a yellow cab-over with a fluid tank body and a boom carrying an enclosed operator cab and spray nozzle
function deice(g) {
  const yel = '#F0C419', R = 0.52;
  cabover(g, { z0: 1.6, z1: 2.96, w: 1.12, yb: 0.62, belt: 1.55, top: 2.6, az: 2.2, R, col: yel });
  for (const s of [1, -1]) rbox(g, s * 0.3, 0.58, -2.9, s * 0.5, 1.0, 1.7, VP.chassis, { r: 0.03 });
  shell(g, { keys: [[-3.0, 0.96, 2.32, 1.12, 1.08], [1.5, 0.96, 2.32, 1.12, 1.08]], e: 6, seg: 14, rf: 0.08, rb: 0.12, arches: [[-1.7, R + 0.1, R]], Y: [-0.2, -0.05],
    col: (i) => i.Y > -0.2 && i.Y < -0.05 && !i.cap ? '#2E3136' : yel });
  for (let k = 0; k < 3; k++) bx(g, -0.95 + k * 0.62, 2.3, -2.4, -0.55 + k * 0.62, 2.4, -1.9, '#D9A821');   // filler hatches
  // turntable and boom, the operator cab at its tip, the nozzle
  revolve(g, [0, 2.28, -2.2], [0, 1, 0], [[0, 0], [0, 0.55], [0.28, 0.55], [0.28, 0]], () => '#55595F', { seg: 16 });
  rbox(g, -0.28, 2.5, -2.55, 0.28, 2.95, -1.85, '#D9A821', { r: 0.06 });
  beam(g, [0, 2.75, -2.25], [0, 3.95, 1.55], 0.34, 0.3, '#D9A821');
  rod(g, [0, 2.4, -1.0], [0, 3.2, -0.6], 0.07, VP.chrome, { seg: 6 });
  shell(g, { keys: [[1.15, 3.55, 4.72, 0.55, 0.5], [2.2, 3.55, 4.72, 0.55, 0.5]], e: 6, seg: 12, rf: 0.08, rb: 0.08, Y: [-0.7], zs: [1.25, 2.1],
    capF: yel, capB: yel, col: (i) => (i.Y > -0.7 && i.Y < 0.85 && Math.abs(i.X) > 0.45 && i.z > 1.25 && i.z < 2.1) ? VP.glass : yel });
  bx(g, -0.38, 3.78, 2.19, 0.38, 4.55, 2.235, VP.glass);
  for (const s of [1, -1]) rbox(g, s * 0.2 - 0.12, 4.68, 2.0, s * 0.2 + 0.12, 4.86, 2.2, E('#F4F2E6', 0.8), { r: 0.04 });
  rod(g, [0.45, 3.68, 1.95], [0.9, 3.5, 2.75], 0.07, '#A03A2C', { seg: 8 });
  revolve(g, [0.9, 3.5, 2.75], [0.45, -0.18, 0.8], [[0, 0.1], [0.3, 0.08], [0.32, 0]], () => '#F2C21B', { seg: 10 });
  axle(g, 2.2, R, 1.13, 0.32, 1.2); axle(g, -1.7, R, 1.13, 0.27, 0.85, { dual: true, sx: [0.4, -0.4] });
}

// follow-me car: a small van in yellow and black squares with a red beacon and antennas on the roof
function follow(g) {
  const yel = '#F2C230', blk = '#1E1F22', R = 0.36, q = 0.5;
  const chk = (a, b) => ((Math.floor(a / q) + Math.floor(b / q)) % 2 + 2) % 2 ? blk : yel;
  const side = (i) => chk(i.z + 2.2, i.y - 0.28), top = (i) => chk(i.z + 2.2, i.x + 1.0);
  // the lower body
  shell(g, { keys: [[-2.2, 0.3, 1.06, 0.98, 0.96], [1.0, 0.28, 1.06, 0.98, 0.96], [1.7, 0.3, 0.93, 0.96, 0.92], [2.2, 0.34, 0.72, 0.92, 0.88]], e: 4, seg: 14, rf: 0.18, rb: 0.12,
    arches: [[1.35, R + 0.07, R], [-1.35, R + 0.07, R]], Y: [-0.58, 0.39], X: [-0.52, 0, 0.52], zs: [-1.7, -1.2, -0.7, -0.2, 0.3, 0.8, 1.3, 1.8],
    col: (i) => i.cap ? (i.Y < -0.58 ? blk : yel) : i.Y < -0.58 ? blk : i.Y > 0.82 ? top(i) : side(i) });
  // the cab glasshouse and the tall load box behind it
  shell(g, { keys: [[-2.15, 1.0, 1.98, 0.96, 0.88], [-0.14, 1.0, 1.98, 0.96, 0.88], [0.06, 1.0, 1.8, 0.96, 0.86], [0.38, 1.0, 1.76, 0.96, 0.86], [1.12, 1.0, 1.07, 0.96, 0.9]],
    e: 4, seg: 14, rf: 0.04, rb: 0.12, Y: [-0.6, 0.62], X: [-0.52, 0, 0.52], zs: [-1.7, -1.2, -0.7, -0.2, 0.3, 0.8, 0.12, 0.92],
    col: (i) => {
      if (i.cap) return yel;
      if (i.z > 0.42 && Math.abs(i.X) < 0.86) return VP.glass;                                                  // windshield
      if (Math.abs(i.X) > 0.5 && i.Y > -0.6 && i.Y < 0.62 && i.z > 0.12 && i.z < 0.92) return VP.glass;         // front door windows
      return i.Y > 0.7 ? top(i) : side(i);
    } });
  bx(g, -0.55, 1.2, -2.21, 0.55, 1.72, -2.14, VP.glass);   // rear window
  lamps(g, 0.5, 0.84, 0.66, 0.8, 2.08, 0.13, E('#FFB84A', 0.9)); lamps(g, 0.72, 0.95, 0.7, 1.0, -2.22, 0.1, VP.tail);
  rbox(g, -0.95, 0.3, 2.06, 0.95, 0.55, 2.26, blk, { axis: 'x', r: 0.08 }); rbox(g, -0.95, 0.32, -2.26, 0.95, 0.55, -2.08, blk, { axis: 'x', r: 0.08 });
  beacon(g, 0, 1.97, -1.75, 0.16, 0.24, VP.red);
  for (const s of [1, -1]) { rod(g, [s * 0.35, 1.72, 0.25], [s * 0.42, 2.62, -0.25], 0.014, VP.dark, { seg: 4 }); mirror(g, s * 0.93, 1.2, 0.85, s, 0.14, blk); }
  axle(g, 1.35, R, 0.98, 0.24, 0.8, { sx: [0] }); axle(g, -1.35, R, 0.98, 0.24, 0.8, { sx: [0] });
}

// ARFF fire truck: a Striker-style crash tender in red-orange with a blue stripe, roller-door lockers, roof and bumper turrets
function fire(g) {
  const or = '#E4572E', blue = '#2D4FB8', R = 0.68, zf = 2.0, zr = -2.1, w = 1.22;
  // the cab: a low nose with a huge raked windshield
  shell(g, { keys: [[1.22, 0.86, 1.86, w, w], [3.22, 0.86, 1.86, w, w * 0.98], [3.56, 0.95, 1.76, w - 0.04, w - 0.08]], e: 5, seg: 16, rf: 0.2, rb: 0.04,
    arches: [[zf, R + 0.1, R]], Y: [-0.6, 0.38, 0.62], col: (i) => i.Y < -0.6 ? '#2E2F33' : (i.Y > 0.38 && i.Y < 0.62 && !i.cap) ? blue : or });
  shell(g, { keys: [[1.28, 1.8, 3.04, w - 0.02, w - 0.1], [2.85, 1.8, 3.06, w - 0.02, w - 0.1], [3.52, 1.8, 1.92, w - 0.06, w - 0.1]], e: 4, seg: 16, rf: 0.05, rb: 0.06,
    Y: [-0.7, 0.62], zs: [1.45, 2.05, 2.15, 2.8, 2.92],
    col: (i) => {
      if (i.cap) return or;
      if (i.z > 2.92 && Math.abs(i.X) < 0.88) return VP.glass;
      if (Math.abs(i.X) > 0.5 && i.Y > -0.7 && i.Y < 0.62 && i.z > 1.45 && i.z < 2.8 && !(i.z > 2.05 && i.z < 2.15)) return VP.glass;
      return or;
    } });
  // the body: lockers with roller doors, the blue stripe
  shell(g, { keys: [[-3.5, 0.9, 3.0, w, w - 0.04], [1.3, 0.9, 3.0, w, w - 0.04]], e: 7, seg: 14, rf: 0.04, rb: 0.12, arches: [[zr, R + 0.1, R]], Y: [0.36, 0.48, -0.75],
    col: (i) => i.Y > 0.36 && i.Y < 0.48 && !i.cap ? blue : i.Y < -0.75 ? '#2E2F33' : or });
  for (const s of [1, -1]) for (const [za, zb] of [[-1.25, -0.05], [0.12, 1.12], [-3.32, -2.98]]) {
    decal(g, [s * 1.207, 1.7, (za + zb) / 2], [0, 0, s > 0 ? -1 : 1], [0, 1, 0], zb - za, 1.0, 0.1, 0, ['#C9CED3', '#AEB4BB']);
  }
  // front bumper with its turret, lamps
  rbox(g, -1.15, 0.5, 3.3, 1.15, 0.98, 3.62, '#2A2C30', { axis: 'x', r: 0.06 });
  revolve(g, [0.5, 0.97, 3.46], [0, 1, 0], [[0, 0], [0, 0.13], [0.2, 0.11], [0.24, 0]], () => '#8E949B', { seg: 10 });
  rod(g, [0.5, 1.12, 3.46], [0.5, 1.2, 3.66], 0.045, VP.chrome, { seg: 6 });
  lamps(g, 0.65, 1.0, 1.05, 1.22, 3.46, 0.12, VP.head);
  // roof turret, light bar, beacons; mirrors on arms
  revolve(g, [0, 3.02, 2.55], [0, 1, 0], [[0, 0], [0, 0.32], [0.16, 0.3], [0.26, 0.16], [0.3, 0]], () => '#8E949B', { seg: 14 });
  rod(g, [0, 3.22, 2.5], [0, 3.36, 3.38], 0.07, '#B9BEC4', { seg: 8 });
  revolve(g, [0, 3.36, 3.38], [0, 0.16, 1], [[0, 0.1], [0.2, 0.06], [0.22, 0]], () => '#2A2C30', { seg: 8 });
  rbox(g, -0.95, 3.02, 1.45, 0.95, 3.14, 1.72, '#2A2C30', { axis: 'x', r: 0.03 });
  for (const [x, c] of [[-0.7, VP.red], [-0.25, VP.blue], [0.25, VP.red], [0.7, VP.blue]]) rbox(g, x - 0.2, 3.1, 1.48, x + 0.2, 3.24, 1.69, c, { axis: 'x', r: 0.04 });
  for (const s of [1, -1]) { mirror(g, s * (w - 0.06), 2.35, 3.0, s, 0.18); for (let k = 0; k < 3; k++) bx(g, s * 1.16, 2.5 + k * 0.11, 0.9, s * 1.2, 2.57 + k * 0.11, 1.0, VP.blue); }
  // ladder up the back, tail lamps
  for (const s of [1, -1]) { rod(g, [s * 0.25, 0.75, -3.53], [s * 0.25, 2.88, -3.53], 0.035, '#B5BBC2', { seg: 5 }); bx(g, s * 0.75, 1.05, -3.53, s * 1.05, 1.3, -3.47, VP.tail); }
  for (let k = 0; k < 7; k++) rod(g, [-0.25, 0.95 + k * 0.3, -3.53], [0.25, 0.95 + k * 0.3, -3.53], 0.022, '#B5BBC2', { seg: 5 });
  axle(g, zf, R, 1.3, 0.42, 1.56, { sx: [0.5, -0.5] }); axle(g, zr, R, 1.3, 0.42, 1.56, { sx: [0.5, -0.5] });
}

// catering truck: a white cab-over with the galley box raised on a scissor lift
function catering(g) {
  const R = 0.5;
  cabover(g, { z0: 1.86, z1: 3.55, w: 1.15, yb: 0.62, belt: 1.55, top: 2.6, az: 2.62, R, col: '#F2F3F1', band: '#3E6FB8' });
  for (const s of [1, -1]) rbox(g, s * 0.3, 0.58, -3.1, s * 0.5, 1.0, 2.0, VP.chassis, { r: 0.03 });
  rbox(g, -1.0, 0.96, -3.1, 1.0, 1.1, 1.75, '#55595F', { r: 0.03 });
  for (const s of [1, -1]) { beam(g, [s * 0.92, 1.08, -2.6], [s * 0.92, 2.22, 1.2], 0.12, 0.16, '#9AA0A6'); beam(g, [s * 0.82, 1.08, 1.2], [s * 0.82, 2.22, -2.6], 0.12, 0.16, '#9AA0A6'); }
  shell(g, { keys: [[-3.2, 2.2, 4.62, 1.24, 1.22], [1.62, 2.2, 4.62, 1.24, 1.22]], e: 8, seg: 12, rf: 0.06, rb: 0.06, Y: [-0.82, -0.66],
    col: (i) => i.Y > -0.82 && i.Y < -0.66 && !i.cap ? '#3E6FB8' : '#EEF0F2' });
  rbox(g, -1.0, 2.16, -3.1, 1.0, 2.26, 1.5, '#55595F', { r: 0.03 });
  for (const s of [1, -1]) bx(g, s * 0.98, 2.55, -2.2, s * 1.26, 4.2, -1.3, '#D9DDE1');   // roller door
  axle(g, 2.62, R, 1.15, 0.32, 1.16); axle(g, -2.4, R, 1.15, 0.27, 0.8, { dual: true, sx: [0.4, -0.4] });
}

// ------------------------------------------------------------------ the parked car (sedan, or kind 1: an SUV / wagon)
function car(g, col, kind) {
  // kept lean (there are hundreds on the map): 8-sided sections, coarse arches, the tyres tucked up into the arches so they
  // hold on without axles, plain blocks for the small parts
  const suv = kind === 1, R = suv ? 0.37 : 0.34, zw = 1.33, yb = suv ? 0.3 : 0.24, belt = suv ? 1.0 : 0.93, dk = '#2A2D33';
  shell(g, { keys: [[-2.05, yb + 0.08, belt - 0.06, 0.92, 0.86], [-1.7, yb, belt + 0.02, 0.96, 0.9], [1.05, yb, belt, 0.96, 0.9], [1.7, yb, suv ? 0.9 : 0.82, 0.95, 0.88], [2.05, yb + 0.06, suv ? 0.76 : 0.66, 0.9, 0.84]],
    e: 4, seg: 8, rf: 0.16, rb: 0.14, rs: 1, nz: 1, na: 3, arches: [[zw, R + 0.05, R - 0.07], [-zw, R + 0.05, R - 0.07]], col });
  const gk = suv ? [[-1.95, belt - 0.05, 1.3, 0.86, 0.8], [-1.75, belt - 0.05, 1.6, 0.86, 0.72], [0.4, belt - 0.05, 1.62, 0.86, 0.72], [1.1, belt - 0.05, belt + 0.06, 0.88, 0.82]]
    : [[-1.55, belt - 0.05, belt + 0.03, 0.85, 0.8], [-0.55, belt - 0.05, 1.46, 0.86, 0.68], [0.32, belt - 0.05, 1.44, 0.86, 0.68], [1.08, belt - 0.05, belt + 0.03, 0.86, 0.8]];
  const r0 = suv ? -1.7 : -0.6, r1 = suv ? 0.36 : 0.3;
  shell(g, { keys: gk, e: 4, seg: 8, rf: 0.03, rb: 0.03, rs: 1, nz: 1, col: (i) => (i.Y > 0.85 && i.z > r0 && i.z < r1) ? col : VP.glass });
  // lamps, grille, mirrors, door handles, bumpers
  lamps(g, 0.5, 0.84, 0.56, 0.66, 1.93, 0.14, VP.head); bx(g, -0.38, 0.4, 1.96, 0.38, 0.54, 2.08, dk);
  lamps(g, 0.55, 0.88, suv ? 0.72 : 0.66, suv ? 0.86 : 0.78, -2.06, 0.13, VP.tail);
  bx(g, -0.86, yb + 0.1, 1.9, 0.86, yb + 0.2, 2.1, dk); bx(g, -0.86, yb + 0.14, -2.1, 0.86, yb + 0.26, -1.92, dk);
  for (const s of [1, -1]) bx(g, s * 0.8, belt - 0.05, 0.62, s * 1.0, belt + 0.1, 0.8, col);
  for (const z of [zw, -zw]) for (const s of [1, -1]) tyre(g, s * 0.83, R, z, R, 0.22, s, { lean: true, seg: 11 });
}

// ------------------------------------------------------------------ the baggage cart (a covered cart) and the people-mover car
function cart(g) {
  const frame = '#E4E6E8', navy = '#26324A';
  rbox(g, -1.3, 0.52, -2.26, 1.3, 0.72, 2.26, '#5F6670', { r: 0.04 });
  for (const [x, z] of [[1.25, 2.2], [-1.25, 2.2], [1.25, -2.2], [-1.25, -2.2]]) rbox(g, x - 0.06, 0.68, z - 0.06, x + 0.06, 2.42, z + 0.06, frame, { r: 0.02, seg: 8 });
  rbox(g, -1.34, 2.36, -2.32, 1.34, 2.5, 2.32, '#F2F3F4', { r: 0.05 });
  rbox(g, -1.24, 0.7, 2.14, 1.24, 2.4, 2.22, frame, { axis: 'x', r: 0.02 });
  decal(g, [0, 1.55, 2.224], [1, 0, 0], [0, 1, 0], 2.3, 1.6, 0.16, 0, ['#E4E6E8', '#C9CDD2']);   // slats, read as rows
  // the right side's curtain is down; the left one is rolled up under the roof so the bags show
  rbox(g, -1.27, 0.72, -2.14, -1.21, 2.37, 2.14, navy, { r: 0.02 });
  rbox(g, 1.21, 1.92, -2.14, 1.27, 2.37, 2.14, navy, { r: 0.02 });
  rod(g, [1.26, 1.92, -2.14], [1.26, 1.92, 2.14], 0.08, navy, { seg: 8 });
  for (const s of [1, -1]) for (const z of [2.27, -2.27]) revolve(g, [s * 1.25, 0.9, z], [0, 0, Math.sign(z)], [[0, 0], [0, 0.06], [0.015, 0.06], [0.015, 0]], () => E('#E0261C', 0.4), { seg: 8 });
  for (const [x0, x1, za, zb, h, c] of [[-1.05, -0.05, -1.7, -0.1, 0.9, '#7A3B2E'], [0.05, 1.05, -0.2, 1.3, 1.0, '#2F4F7A'], [-1.0, 0.1, 0.2, 1.45, 0.6, '#3F5A3A'], [0.1, 1.0, -1.8, -0.5, 0.55, '#59606B']])
    rbox(g, x0, 0.7, za, x1, 0.7 + h, zb, c, { r: 0.06 });
  rod(g, [0, 0.6, -2.0], [0, 0.42, -2.98], 0.05, '#3A3A3C', { seg: 6 });
  revolve(g, [0, 0.42, -2.98], [0, 1, 0], [[-0.03, 0], [-0.03, 0.1], [0.03, 0.1], [0.03, 0]], () => '#3A3A3C', { seg: 10 });
  for (const z of [1.6, -1.6]) axle(g, z, 0.3, 1.18, 0.2, 0.6, { lean: true });
}
function train(g) {
  const white = '#F4F6F8', band = '#E2563B', roof = '#DCE2E8', wins = [[-3.0, -2.0], [-1.75, -0.75], [0.75, 1.75], [2.0, 3.0]];
  const glassAt = (z) => wins.some(([a, b]) => z > a && z < b) || (z > -0.55 && z < 0.55);
  shell(g, { keys: [[-3.5, 0.22, 3.0, 1.33, 1.24], [3.5, 0.22, 3.0, 1.33, 1.24]], e: 5, seg: 18, rf: 0.55, rb: 0.55, rs: 4, capF: white, capB: white, Y: [-0.72, -0.42, -0.28, 0.6, 0.74, 0.84], zs: wins.flat().concat([-0.55, 0.55, -0.6, 0.6]),
    col: (i) => {
      if (i.Y > 0.84) return roof;
      if (i.Y < -0.72) return '#8E96A0';
      const endZone = Math.abs(i.z) > 3.06;
      if (endZone) return i.Y > -0.2 && i.Y < 0.74 && Math.abs(i.X) < 0.86 ? VP.glass : white;
      if (Math.abs(i.X) > 0.7 && i.Y > -0.28 && i.Y < 0.74) return glassAt(i.z) ? VP.glass : band;
      if (Math.abs(i.X) > 0.7 && i.Y > -0.72 && i.Y < -0.28 && i.z > -0.55 && i.z < 0.55) return VP.glass;    // the doors are glass to the floor
      if (Math.abs(i.X) > 0.7 && (i.Y > 0.74 || (i.Y > -0.42 && i.Y < -0.28))) return band;
      return white;
    } });
  for (const s of [1, -1]) { revolve(g, [s * 1.33, 0.68, -2.5], [s, 0, 0], [[-0.02, 0], [-0.02, 0.24], [0.012, 0.24], [0.012, 0]], (i) => i === 1 ? '#2F6FD0' : E('#F4F6F8', 0.2), { seg: 14 }); }
  for (const s of [1, -1]) bx(g, -0.68, 1.2, s > 0 ? 3.48 : -3.515, 0.68, 2.36, s > 0 ? 3.515 : -3.48, VP.glass);   // end windscreens
  for (const z of [3.42, -3.42]) lamps(g, 0.55, 0.85, 0.55, 0.72, z - Math.sign(z) * 0.1, Math.sign(z) * 0.14, z > 0 ? VP.head : VP.tail);
  for (const z of [2.4, -2.4]) { rbox(g, -1.0, 0.02, z - 0.55, 1.0, 0.3, z + 0.55, '#4A525C', { r: 0.04 }); for (const s of [1, -1]) tyre(g, s * 1.06, 0.18, z, 0.16, 0.12, s, { lean: true, seg: 10 }); }
}

// ------------------------------------------------------------------ entry points
const BUILD = { ops, fuel, plow, bag, tug, deice, follow, fire, catering };
const CACHE = new Map();
// a vehicle by type ('ops', 'fuel', 'plow', 'bag', 'tug', 'deice', 'follow', 'fire', 'catering'); with `into`, drawn into that
// mesh through its base matrix (a building's parked plow) and returned
export function vehicleInto(m, type) {
  if (!CACHE.has(type)) { const g = new MB(); (BUILD[type] || ops)(g); CACHE.set(type, g); }
  return appendInto(m, CACHE.get(type));
}
// a parked car in a colour; kind 0 = sedan, 1 = SUV / wagon. Built once per colour and kind (callers copy it)
export function carMesh(col, kind = 0) {
  const k = 'car' + col + kind; if (!CACHE.has(k)) { const g = new MB(); car(g, col, kind); CACHE.set(k, g); }
  return CACHE.get(k);
}
export function carInto(m, col, kind = 0) { return appendInto(m, carMesh(col, kind)); }
export function cartInto(m) { if (!CACHE.has('cart')) { const g = new MB(); cart(g); CACHE.set('cart', g); } return appendInto(m, CACHE.get('cart')); }
export function trainInto(m) { if (!CACHE.has('train')) { const g = new MB(); train(g); CACHE.set('train', g); } return appendInto(m, CACHE.get('train')); }

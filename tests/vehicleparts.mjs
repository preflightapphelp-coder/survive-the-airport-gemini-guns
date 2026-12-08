// Build 3f: every vehicle model must be one connected piece (the same check as planeparts.mjs: parts that share vertices,
// joined when they touch or pass through each other). Anything not joined to the main body is reported as a loose part.
// It also checks each vehicle stays inside its old footprint (the map's collision rects were made for those sizes).
import { vehicleMesh, carMesh, trainCarMesh } from '../js/render/models.js';
import { cartMesh } from '../js/game/survmodels.js';
const TOL = 0.03;
const COL = [];
function collect(list) {   // [{ mb, m }] -> flat triangles in one frame
  const P = []; COL.length = 0;
  for (const { mb, m } of list) for (let i = 0; i < mb.p.length; i += 3) { const x = mb.p[i], y = mb.p[i + 1], z = mb.p[i + 2]; COL.push(mb.c.slice(i, i + 3)); P.push(m ? [m[0] * x + m[4] * y + m[8] * z + m[12], m[1] * x + m[5] * y + m[9] * z + m[13], m[2] * x + m[6] * y + m[10] * z + m[14]] : [x, y, z]); }
  return P;
}
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
function closest(p, a, b, c) {   // closest point on triangle (Ericson)
  const ab = sub(b, a), ac = sub(c, a), ap = sub(p, a), d1 = dot(ab, ap), d2 = dot(ac, ap); if (d1 <= 0 && d2 <= 0) return a;
  const bp = sub(p, b), d3 = dot(ab, bp), d4 = dot(ac, bp); if (d3 >= 0 && d4 <= d3) return b;
  const vc = d1 * d4 - d3 * d2; if (vc <= 0 && d1 >= 0 && d3 <= 0) { const v = d1 / (d1 - d3); return [a[0] + ab[0] * v, a[1] + ab[1] * v, a[2] + ab[2] * v]; }
  const cp = sub(p, c), d5 = dot(ab, cp), d6 = dot(ac, cp); if (d6 >= 0 && d5 <= d6) return c;
  const vb = d5 * d2 - d1 * d6; if (vb <= 0 && d2 >= 0 && d6 <= 0) { const w = d2 / (d2 - d6); return [a[0] + ac[0] * w, a[1] + ac[1] * w, a[2] + ac[2] * w]; }
  const va = d3 * d6 - d5 * d4; if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) { const w = (d4 - d3) / ((d4 - d3) + (d5 - d6)); return [b[0] + (c[0] - b[0]) * w, b[1] + (c[1] - b[1]) * w, b[2] + (c[2] - b[2]) * w]; }
  const den = 1 / (va + vb + vc), v = vb * den, w = vc * den; return [a[0] + ab[0] * v + ac[0] * w, a[1] + ab[1] * v + ac[1] * w, a[2] + ab[2] * v + ac[2] * w];
}
function segHits(p, q, a, b, c) {   // segment p-q through triangle a-b-c (Moller-Trumbore)
  const d = sub(q, p), e1 = sub(b, a), e2 = sub(c, a), h = cross(d, e2), det = dot(e1, h); if (Math.abs(det) < 1e-12) return false;
  const f = 1 / det, s = sub(p, a), u = f * dot(s, h); if (u < 0 || u > 1) return false;
  const qq = cross(s, e1), v = f * dot(d, qq); if (v < 0 || u + v > 1) return false;
  const t = f * dot(e2, qq); return t >= 0 && t <= 1;
}
function looseParts(P) {
  const nT = P.length / 3, key = (p) => p.map(v => Math.round(v * 1e4)).join(',');
  const par = Array.from({ length: nT }, (_, i) => i), find = (i) => { while (par[i] !== i) { par[i] = par[par[i]]; i = par[i]; } return i; }, uni = (a, b) => { a = find(a); b = find(b); if (a !== b) par[a] = b; };
  const seen = new Map();
  for (let t = 0; t < nT; t++) for (let k = 0; k < 3; k++) { const kk = key(P[t * 3 + k]); if (seen.has(kk)) uni(t, seen.get(kk)); else seen.set(kk, t); }
  const comps = new Map();
  for (let t = 0; t < nT; t++) { const r = find(t); if (!comps.has(r)) comps.set(r, { tris: [], bb: [1e9, 1e9, 1e9, -1e9, -1e9, -1e9] }); const C = comps.get(r); C.tris.push(t); for (let k = 0; k < 3; k++) { const p = P[t * 3 + k]; for (let a = 0; a < 3; a++) { C.bb[a] = Math.min(C.bb[a], p[a]); C.bb[a + 3] = Math.max(C.bb[a + 3], p[a]); } } }
  const L = [...comps.values()]; L.forEach((c, i) => c.i = i);
  const gp = L.map((_, i) => i), gf = (i) => { while (gp[i] !== i) { gp[i] = gp[gp[i]]; i = gp[i]; } return i; }, gu = (a, b) => { a = gf(a); b = gf(b); if (a !== b) gp[a] = b; };
  const inBB = (p, bb, tol) => p[0] >= bb[0] - tol && p[0] <= bb[3] + tol && p[1] >= bb[1] - tol && p[1] <= bb[4] + tol && p[2] >= bb[2] - tol && p[2] <= bb[5] + tol;
  const triBB = (t) => { const a = P[t * 3], b = P[t * 3 + 1], c = P[t * 3 + 2]; return [Math.min(a[0], b[0], c[0]), Math.min(a[1], b[1], c[1]), Math.min(a[2], b[2], c[2]), Math.max(a[0], b[0], c[0]), Math.max(a[1], b[1], c[1]), Math.max(a[2], b[2], c[2])]; };
  const bbHit = (a, b, tol) => a[0] <= b[3] + tol && b[0] <= a[3] + tol && a[1] <= b[4] + tol && b[1] <= a[4] + tol && a[2] <= b[5] + tol && b[2] <= a[5] + tol;
  const touch = (A, B) => {
    const tb = B.tris.filter(t => bbHit(triBB(t), A.bb, TOL)), ta = A.tris.filter(t => bbHit(triBB(t), B.bb, TOL));
    if (!tb.length || !ta.length) return false;
    for (const [X, tx, ty] of [[A, ta, tb], [B, tb, ta]]) {
      const pts = []; for (const t of tx) for (let k = 0; k < 3; k++) pts.push(P[t * 3 + k]);
      for (const p of pts) for (const t of ty) { const c = closest(p, P[t * 3], P[t * 3 + 1], P[t * 3 + 2]); if (Math.hypot(p[0] - c[0], p[1] - c[1], p[2] - c[2]) <= TOL) return true; }
      for (const t of tx) for (const [i, j] of [[0, 1], [1, 2], [2, 0]]) { const p = P[t * 3 + i], q = P[t * 3 + j]; for (const u of ty) if (segHits(p, q, P[u * 3], P[u * 3 + 1], P[u * 3 + 2])) return true; }
    }
    return false;
  };
  for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++) { if (gf(i) === gf(j) || !bbHit(L[i].bb, L[j].bb, TOL)) continue; if (touch(L[i], L[j])) gu(i, j); }
  const groups = new Map(); L.forEach((c, i) => { const g = gf(i); if (!groups.has(g)) groups.set(g, []); groups.get(g).push(c); });
  const G = [...groups.values()].sort((a, b) => b.reduce((s, c) => s + c.tris.length, 0) - a.reduce((s, c) => s + c.tris.length, 0));
  return { parts: L.length, loose: G.slice(1).map(g => { const bb = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9]; let n = 0; for (const c of g) { n += c.tris.length; for (let a = 0; a < 3; a++) { bb[a] = Math.min(bb[a], c.bb[a]); bb[a + 3] = Math.max(bb[a + 3], c.bb[a + 3]); } } const t0 = g[0].tris[0], c = COL[t0 * 3].map(v => Math.round(v * 255).toString(16).padStart(2, '0')).join(''); return { tris: n, col: '#' + c, at: [0, 1, 2].map(a => +((bb[a] + bb[a + 3]) / 2).toFixed(2)), size: [0, 1, 2].map(a => +(bb[a + 3] - bb[a]).toFixed(2)) }; }) };
}
// ---- the vehicles, with the old models' bounds [x0, z0, x1, z1] (a little slack for lamps and mirrors)
const OLD = { ops: [-1.3, -2.6, 1.3, 2.6], fuel: [-1.35, -3.45, 1.35, 3.15], plow: [-2.3, -2.8, 2.3, 3.9], bag: [-1.1, -4.3, 1.1, 3.25], tug: [-1.45, -2.15, 1.45, 2.65],
  deice: [-1.35, -3.85, 1.35, 3.1], follow: [-1.2, -2.3, 1.2, 2.3], fire: [-1.45, -3.6, 1.45, 3.7], catering: [-1.35, -3.25, 1.35, 3.65], car0: [-1.05, -2.15, 1.05, 2.15], car1: [-1.05, -2.15, 1.05, 2.15],
  cart: [-1.36, -3.1, 1.36, 2.35], train: [-1.4, -3.55, 1.4, 3.55] };
const make = { car0: () => carMesh('#C9473B', 0), car1: () => carMesh('#3E6FB8', 1), cart: cartMesh, train: trainCarMesh };
let bad = 0;
for (const name of Object.keys(OLD)) {
  const mb = (make[name] || (() => vehicleMesh(name)))(), P = collect([{ mb }]);
  const t0 = Date.now(), r = looseParts(P), b = OLD[name];
  let out = 0, ymin = 1e9; for (const p of P) { if (p[0] < b[0] || p[0] > b[2] || p[2] < b[1] || p[2] > b[3]) out++; ymin = Math.min(ymin, p[1]); }
  const ok = !r.loose.length && !out && ymin > -0.02;
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}: ${P.length / 3} tris, ${r.parts} parts, ${r.loose.length} loose, ${out} vertices outside the old footprint, lowest y ${ymin.toFixed(3)} (${Date.now() - t0} ms)`);
  for (const l of r.loose.slice(0, 12)) console.log('   loose:', JSON.stringify(l));
  bad += ok ? 0 : 1;
}
console.log(bad ? `FAILED: ${bad} vehicles` : 'ALL PASSED');
process.exitCode = bad ? 1 : 0;

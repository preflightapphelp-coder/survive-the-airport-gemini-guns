import { MB, hex, shade, mix } from '../engine/mesh.js';

const TAU = Math.PI * 2;
const lerp = (a, b, t) => a + (b - a) * t;
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

// Build a smooth lofted prism/tube along Z from stations [{ z, y, w, h, topR, botR }, ...]
// using `m.tri(...)` with gentle bevels so receivers, slides, handguards, and stocks look sculpted.
function loftZ(m, stations, col, o = {}) {
  const n = stations.length;
  if (n < 2) return;
  const segs = o.segs || 8;
  const emi = o.emi || 0;
  const baseCol = hex(col);
  const topCol = o.topCol ? hex(o.topCol) : shade(baseCol, 1.12);
  const botCol = o.botCol ? hex(o.botCol) : shade(baseCol, 0.72);
  const sideCol = o.sideCol ? hex(o.sideCol) : baseCol;

  // Cross-section point at angle `a` around a station
  const ptAt = (st, a) => {
    const hw = st.w * 0.5;
    const hh = st.h * 0.5;
    const ca = Math.cos(a), sa = Math.sin(a);
    const bevel = st.bevel ?? 0.25;
    // Rounded-rect superellipse profile for smooth low-poly bevels
    const exp = 2 / Math.max(0.15, bevel);
    const x = st.x ?? 0;
    const px = x + Math.sign(ca) * Math.pow(Math.abs(ca), 2 / exp) * hw;
    const py = st.y + Math.sign(sa) * Math.pow(Math.abs(sa), 2 / exp) * hh;
    return [px, py, st.z];
  };

  const colAt = (a) => {
    const s = Math.sin(a);
    if (s > 0.65) return topCol;
    if (s < -0.65) return botCol;
    return sideCol;
  };

  for (let i = 0; i < n - 1; i++) {
    const A = stations[i], B = stations[i + 1];
    for (let j = 0; j < segs; j++) {
      const a0 = (j / segs) * TAU;
      const a1 = ((j + 1) / segs) * TAU;
      const p00 = ptAt(A, a0), p10 = ptAt(A, a1);
      const p11 = ptAt(B, a1), p01 = ptAt(B, a0);
      const cA = colAt((a0 + a1) * 0.5);
      m.tri(p00, p10, p11, cA, cA, cA);
      m.tri(p00, p11, p01, cA, cA, cA);
      if (emi) {
        const idx = m.e.length - 6;
        for (let k = 0; k < 6; k++) m.e[idx + k] = emi;
      }
    }
  }

  if (o.capFront !== false) {
    const last = stations[n - 1];
    const ctr = [last.x ?? 0, last.y, last.z];
    const cc = shade(baseCol, 0.85);
    for (let j = 0; j < segs; j++) {
      const a0 = (j / segs) * TAU, a1 = ((j + 1) / segs) * TAU;
      m.tri(ctr, ptAt(last, a0), ptAt(last, a1), cc, cc, cc);
    }
  }
  if (o.capBack !== false) {
    const first = stations[0];
    const ctr = [first.x ?? 0, first.y, first.z];
    const cc = shade(baseCol, 0.7);
    for (let j = 0; j < segs; j++) {
      const a0 = (j / segs) * TAU, a1 = ((j + 1) / segs) * TAU;
      m.tri(ctr, ptAt(first, a1), ptAt(first, a0), cc, cc, cc);
    }
  }
}

// Loft a curved magazine or angled grip along a quadratic Bezier curve in (y, z)
function loftCurve(m, p0, p1, p2, steps, wBase, wTip, dBase, dTip, col, o = {}) {
  const segs = o.segs || 6;
  const c0 = hex(col);
  const c1 = shade(c0, 0.82);
  const pts = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const u = 1 - t;
    const py = u * u * p0[1] + 2 * u * t * p1[1] + t * t * p2[1];
    const pz = u * u * p0[2] + 2 * u * t * p1[2] + t * t * p2[2];
    const px = lerp(p0[0], p2[0], t);
    // Tangent in YZ plane
    const ty = 2 * u * (p1[1] - p0[1]) + 2 * t * (p2[1] - p1[1]);
    const tz = 2 * u * (p1[2] - p0[2]) + 2 * t * (p2[2] - p1[2]);
    const tl = Math.hypot(ty, tz) || 1;
    // Normal in YZ plane pointing forward/outward
    const ny = -tz / tl, nz = ty / tl;
    const w = lerp(wBase, wTip, t);
    const d = lerp(dBase, dTip, t);
    pts.push({ px, py, pz, ny, nz, w, d });
  }

  const ring = (q, a) => {
    const ca = Math.cos(a), sa = Math.sin(a);
    const x = q.px + ca * (q.w * 0.5);
    const along = sa * (q.d * 0.5);
    // Slight cross-section tilt along curve normal
    const y = q.py + along * q.ny - sa * 0.02 * q.nz;
    const z = q.pz + along * q.nz + sa * 0.02 * q.ny;
    return [x, y, z];
  };

  for (let i = 0; i < steps; i++) {
    const A = pts[i], B = pts[i + 1];
    for (let j = 0; j < segs; j++) {
      const a0 = (j / segs) * TAU, a1 = ((j + 1) / segs) * TAU;
      const col = Math.sin((a0 + a1) * 0.5) < 0 ? c1 : c0;
      m.tri(ring(A, a0), ring(A, a1), ring(B, a1), col, col, col);
      m.tri(ring(A, a0), ring(B, a1), ring(B, a0), col, col, col);
    }
  }

  // Cap tip end
  const tip = pts[steps];
  const tipCol = o.tipCol ? hex(o.tipCol) : c1;
  const ctr = [tip.px, tip.py, tip.pz];
  for (let j = 0; j < segs; j++) {
    const a0 = (j / segs) * TAU, a1 = ((j + 1) / segs) * TAU;
    m.tri(ctr, ring(tip, a0), ring(tip, a1), tipCol, tipCol, tipCol);
  }
}

export function gunMesh(key) {
  // Frame: grip at the origin, barrel toward +z, y up.
  const m = new MB();
  const metal = '#2B2E33';
  const dark = '#1A1C20';
  const steel = '#5A6068';
  const tan = '#B59A6A';
  const wood = '#7A5534';
  const od = '#4B5A3A';
  const polymer = '#32363C';

  // Trigger guard loop + curved trigger physically seated into lower receiver
  const addTriggerGroup = (z, yBase = -0.14) => {
    loftCurve(
      m,
      [0, yBase + 0.02, z + 0.03],
      [0, yBase - 0.22, z + 0.16],
      [0, yBase - 0.02, z + 0.32],
      6,
      0.07, 0.07, 0.04, 0.04,
      dark,
      { segs: 5, capFront: false }
    );
    loftCurve(
      m,
      [0, yBase - 0.01, z + 0.16],
      [0, yBase - 0.09, z + 0.13],
      [0, yBase - 0.15, z + 0.09],
      4,
      0.045, 0.035, 0.035, 0.03,
      steel,
      { segs: 5 }
    );
  };

  // Ergonomic angled pistol grip seated into bottom of receiver around y = -0.12
  const addGrip = (z, c = polymer, yTop = -0.12, rakeZ = -0.22, lenY = 0.62) => {
    const p0 = [0, yTop, z];
    const p1 = [0, yTop - lenY * 0.52, z + rakeZ * 0.45];
    const p2 = [0, yTop - lenY, z + rakeZ];
    loftCurve(m, p0, p1, p2, 6, 0.23, 0.25, 0.31, 0.34, c, { segs: 8, tipCol: shade(c, 0.65) });
    // Grip checkering ribs hugging the backstrap
    for (let k = 1; k <= 4; k++) {
      const t = k / 5;
      const u = 1 - t;
      const gy = u * u * p0[1] + 2 * u * t * p1[1] + t * t * p2[1];
      const gz = u * u * p0[2] + 2 * u * t * p1[2] + t * t * p2[2];
      m.box(0, gy, gz - 0.155, 0.245, 0.035, 0.03, shade(c, 1.28), { rx: -0.22 });
    }
  };

  // Picatinny rail base + cross-slots seated directly onto `yTop`
  const addRail = (z0, z1, yTop, w = 0.16) => {
    const len = z1 - z0;
    const zMid = (z0 + z1) * 0.5;
    m.box(0, yTop - 0.02, zMid, w, 0.06, len, dark);
    for (let z = z0 + 0.07; z < z1 - 0.04; z += 0.14) {
      m.box(0, yTop + 0.02, z, w * 1.04, 0.035, 0.06, metal);
    }
  };

  // Rear & front sights mounted cleanly on receiver/barrel
  const addSights = (zr, zf, yBase, postH = 0.22, glowCol = '#E8F04A') => {
    // Rear sight base & twin wings
    m.box(0, yBase - 0.02, zr, 0.16, 0.12, 0.12, dark);
    m.box(0.055, yBase + 0.08, zr, 0.035, 0.09, 0.07, dark);
    m.box(-0.055, yBase + 0.08, zr, 0.035, 0.09, 0.07, dark);
    // Front sight blade + tritium dot
    m.box(0, yBase - 0.02, zf, 0.055, postH, 0.07, dark);
    m.sph(0, yBase + postH - 0.01, zf, 0.045, 0.045, 0.045, glowCol, { emi: 1.2, tiny: true });
  };

  // Barrel + muzzle brake/flash hider extending forward from `z0`
  const addBarrel = (z0, len, yAxis = 0.08, d = 0.12, c = dark, withBrake = true) => {
    m.cyl(0, yAxis, z0 + len * 0.5, d, len, c, { axis: 'z', seg: 10 });
    if (withBrake) {
      const zb = z0 + len + 0.14;
      m.cyl(0, yAxis, zb, d * 1.45, 0.32, metal, { axis: 'z', seg: 10 });
      m.cyl(0, yAxis, zb - 0.06, d * 1.52, 0.04, dark, { axis: 'z', seg: 10 });
      m.cyl(0, yAxis, zb + 0.06, d * 1.52, 0.04, dark, { axis: 'z', seg: 10 });
    }
  };

  // Optical scope with two mount rings anchored onto `yRail`
  const addScope = (zMid, yRail, tubeY, len = 1.35, tubeR = 0.12) => {
    // Two saddle rings connecting yRail up to tubeY
    for (const dz of [-len * 0.26, len * 0.26]) {
      const zr = zMid + dz;
      const postH = Math.max(0.08, (tubeY - yRail) + 0.04);
      m.box(0, yRail - 0.01, zr, 0.15, postH, 0.12, steel);
      m.cyl(0, tubeY, zr, tubeR * 2.25, 0.11, metal, { axis: 'z', seg: 10 });
    }
    // Main scope tube, objective bell, eyepiece, turrets, and lens
    m.cyl(0, tubeY, zMid, tubeR * 2, len, dark, { axis: 'z', seg: 12 });
    m.cyl(0, tubeY, zMid + len * 0.42, tubeR * 2.85, 0.28, dark, { axis: 'z', seg: 12 });
    m.cyl(0, tubeY, zMid - len * 0.42, tubeR * 2.5, 0.22, dark, { axis: 'z', seg: 12 });
    m.cyl(0, tubeY, zMid + len * 0.56, tubeR * 2.55, 0.04, '#7FB6DE', { axis: 'z', seg: 12, emi: 0.7 });
    m.cyl(0, tubeY + tubeR * 1.35, zMid, 0.1, 0.12, steel, { seg: 8 });
    m.cyl(tubeR * 1.35, tubeY, zMid, 0.1, 0.1, steel, { axis: 'x', seg: 8 });
  };

  // Folding/articulated bipod legs mounted under front handguard at `zMount`
  const addBipod = (zMount, yUnder, legLen = 0.58, spread = 0.36) => {
    // Clamp collar around handguard/barrel
    m.box(0, yUnder + 0.06, zMount, 0.22, 0.14, 0.14, dark);
    for (const sx of [-1, 1]) {
      const pTop = [sx * 0.08, yUnder, zMount];
      const pBot = [sx * spread, yUnder - legLen, zMount + 0.06];
      const dx = pBot[0] - pTop[0], dy = pBot[1] - pTop[1], dz = pBot[2] - pTop[2];
      const L = Math.hypot(dx, dy, dz) || 1;
      const mid = [(pTop[0] + pBot[0]) * 0.5, (pTop[1] + pBot[1]) * 0.5, (pTop[2] + pBot[2]) * 0.5];
      const rz = Math.atan2(-dx, -dy);
      m.cyl(mid[0], mid[1], mid[2], 0.045, L, dark, { rz, seg: 8 });
      // Rubber foot pad at tip
      m.cyl(pBot[0], pBot[1], pBot[2], 0.065, 0.05, steel, { rz, seg: 8 });
    }
  };

  switch (key) {
    case 'pistol': {
      // P-9 Pistol: sculpted polymer frame, beveled slide, serrations, sights, magazine, grip
      loftZ(m, [
        { z: -0.14, y: -0.04, w: 0.23, h: 0.18, bevel: 0.35 },
        { z: 0.32, y: -0.04, w: 0.24, h: 0.19, bevel: 0.35 },
        { z: 0.82, y: -0.05, w: 0.22, h: 0.17, bevel: 0.3 },
      ], polymer, { segs: 8, topCol: '#3E434B', botCol: dark });

      // Rounded-top slide overlapping frame
      loftZ(m, [
        { z: -0.16, y: 0.13, w: 0.26, h: 0.25, bevel: 0.42 },
        { z: 0.40, y: 0.13, w: 0.26, h: 0.25, bevel: 0.42 },
        { z: 0.84, y: 0.125, w: 0.25, h: 0.23, bevel: 0.45 },
      ], metal, { segs: 10, topCol: steel, botCol: dark });

      // Rear slide serrations & ejection port
      for (let k = 0; k < 5; k++) {
        m.box(0, 0.14, -0.11 + k * 0.065, 0.268, 0.17, 0.025, dark);
      }
      m.box(0.132, 0.16, 0.42, 0.02, 0.09, 0.22, dark);
      m.cyl(0, 0.11, 0.86, 0.095, 0.06, dark, { axis: 'z', seg: 10 });
      // Under-barrel accessory rail
      m.box(0, -0.13, 0.68, 0.17, 0.05, 0.26, dark);
      // Hammer at rear of slide
      m.box(0, 0.23, -0.14, 0.07, 0.09, 0.08, dark, { rx: -0.25 });

      addSights(-0.08, 0.76, 0.24, 0.11);
      addTriggerGroup(0.08, -0.11);
      addGrip(-0.02, polymer, -0.11, -0.20, 0.66);
      // Magazine baseplate seated at bottom of grip
      m.box(0, -0.80, -0.23, 0.255, 0.07, 0.35, dark, { rx: -0.20 });
      break;
    }

    case 'smg': {
      // MP-9 SMG: compact receiver, top rail, foregrip, suppressor, folding stock, curved mag
      loftZ(m, [
        { z: -0.28, y: 0.02, w: 0.28, h: 0.36, bevel: 0.35 },
        { z: 0.35, y: 0.02, w: 0.30, h: 0.38, bevel: 0.35 },
        { z: 0.98, y: 0.03, w: 0.28, h: 0.34, bevel: 0.38 },
      ], metal, { segs: 8, topCol: '#3A3F47', botCol: dark });

      // Upper cover & Picatinny rail
      m.box(0, 0.21, 0.35, 0.26, 0.07, 1.18, polymer);
      addRail(-0.12, 0.92, 0.25, 0.16);
      addSights(-0.08, 0.88, 0.29, 0.14);

      // Ejection port, charging handle, selector
      m.box(0.152, 0.08, 0.35, 0.02, 0.13, 0.32, dark);
      m.box(-0.165, 0.12, 0.68, 0.06, 0.06, 0.28, steel);
      m.box(0.155, -0.05, 0.05, 0.03, 0.06, 0.1, '#D9443A');

      // Angled forward grip seated into bottom of front handguard
      loftCurve(
        m,
        [0, -0.12, 0.88],
        [0, -0.28, 0.94],
        [0, -0.44, 1.00],
        5,
        0.14, 0.12, 0.16, 0.14,
        dark,
        { segs: 6 }
      );

      // Slightly curved SMG magazine seated into magwell
      loftCurve(
        m,
        [0, -0.16, 0.52],
        [0, -0.48, 0.56],
        [0, -0.80, 0.62],
        5,
        0.19, 0.20, 0.25, 0.26,
        dark,
        { segs: 6, tipCol: metal }
      );

      addTriggerGroup(0.10, -0.15);
      addGrip(-0.05, dark, -0.15, -0.22, 0.58);

      // Barrel + ribbed suppressor attached at front of receiver
      addBarrel(0.96, 0.36, 0.08, 0.12, dark, false);
      m.cyl(0, 0.08, 1.48, 0.22, 0.52, dark, { axis: 'z', seg: 12 });
      for (let k = 0; k < 4; k++) {
        m.cyl(0, 0.08, 1.30 + k * 0.12, 0.238, 0.03, steel, { axis: 'z', seg: 12 });
      }

      // Folding wire stock with twin struts anchored into rear of receiver
      for (const dy of [0.04, -0.08]) {
        m.box(0, dy, -0.58, 0.075, 0.075, 0.64, steel);
      }
      m.box(0, -0.02, -0.90, 0.11, 0.38, 0.10, dark);
      break;
    }

    case 'shotgun': {
      // Pump-12 Shotgun: receiver, long barrel, under-barrel magazine tube, grooved wood pump & stock
      loftZ(m, [
        { z: -0.35, y: -0.02, w: 0.29, h: 0.40, bevel: 0.36 },
        { z: 0.15, y: -0.02, w: 0.30, h: 0.42, bevel: 0.36 },
        { z: 0.66, y: -0.02, w: 0.29, h: 0.40, bevel: 0.36 },
      ], metal, { segs: 8, topCol: steel, botCol: dark });

      m.box(0.152, 0.06, 0.22, 0.02, 0.17, 0.38, dark);
      addBarrel(0.64, 2.15, 0.10, 0.16, metal, false);
      m.cyl(0, 0.10, 2.78, 0.21, 0.12, dark, { axis: 'z', seg: 10 });

      // Magazine tube running under barrel from receiver to barrel ring
      m.cyl(0, -0.11, 1.58, 0.145, 1.88, dark, { axis: 'z', seg: 10 });

      // Ribbed wood pump forend sliding smoothly over magazine tube
      loftZ(m, [
        { z: 0.84, y: -0.11, w: 0.30, h: 0.28, bevel: 0.42 },
        { z: 1.26, y: -0.11, w: 0.32, h: 0.30, bevel: 0.42 },
        { z: 1.68, y: -0.11, w: 0.30, h: 0.28, bevel: 0.42 },
      ], wood, { segs: 10, topCol: mix(wood, '#FFFFFF', 0.12), botCol: shade(wood, 0.72) });
      for (let k = 0; k < 6; k++) {
        m.box(0, -0.11, 0.90 + k * 0.145, 0.33, 0.29, 0.035, shade(wood, 0.68));
      }

      // Ventilated rib along top of barrel + brass/gold bead front sight
      m.box(0, 0.21, 1.55, 0.055, 0.045, 1.85, dark);
      m.sph(0, 0.25, 2.72, 0.055, 0.055, 0.055, '#F0C53A', { emi: 1.0, tiny: true });

      addTriggerGroup(0.0, -0.14);
      addGrip(-0.14, wood, -0.14, -0.26, 0.56);

      // Swept wood buttstock joined cleanly to rear of receiver + recoil pad + side saddle shells
      loftZ(m, [
        { z: -0.32, y: -0.06, w: 0.27, h: 0.36, bevel: 0.38 },
        { z: -0.82, y: -0.14, w: 0.26, h: 0.42, bevel: 0.38 },
        { z: -1.32, y: -0.22, w: 0.28, h: 0.54, bevel: 0.35 },
      ], wood, { segs: 8, topCol: mix(wood, '#FFFFFF', 0.12), botCol: shade(wood, 0.72) });
      m.box(0, -0.24, -1.35, 0.29, 0.56, 0.08, dark, { rx: 0.14 });

      for (let k = 0; k < 4; k++) {
        m.cyl(0.155, -0.06, -0.12 + k * 0.15, 0.09, 0.05, '#C9473B', { axis: 'x', seg: 8 });
      }
      // Sling swivels anchored under mag cap and buttstock
      m.box(0, -0.20, 2.48, 0.05, 0.07, 0.05, steel);
      m.box(0, -0.50, -1.25, 0.05, 0.07, 0.05, steel);
      break;
    }

    case 'rifle': {
      // M4 Assault Rifle: tan upper/lower receivers, handguard, red-dot optic, vertical grip, curved mag, stock
      loftZ(m, [
        { z: -0.24, y: -0.05, w: 0.29, h: 0.34, bevel: 0.32 },
        { z: 0.32, y: -0.05, w: 0.30, h: 0.36, bevel: 0.32 },
        { z: 0.85, y: -0.05, w: 0.29, h: 0.34, bevel: 0.32 },
      ], tan, { segs: 8, topCol: shade(tan, 1.12), botCol: shade(tan, 0.75) });

      loftZ(m, [
        { z: -0.26, y: 0.17, w: 0.27, h: 0.19, bevel: 0.35 },
        { z: 0.40, y: 0.17, w: 0.28, h: 0.20, bevel: 0.35 },
        { z: 1.02, y: 0.17, w: 0.27, h: 0.19, bevel: 0.35 },
      ], tan, { segs: 8, topCol: shade(tan, 1.12), botCol: shade(tan, 0.75) });

      m.box(0.145, 0.12, 0.35, 0.02, 0.13, 0.38, dark);
      m.cyl(0.165, 0.10, 0.10, 0.11, 0.11, dark, { axis: 'x', seg: 8 });
      m.box(0, 0.27, -0.30, 0.21, 0.05, 0.16, dark);
      m.box(0.155, -0.02, 0.05, 0.03, 0.06, 0.1, '#D9443A');

      addRail(-0.20, 1.02, 0.28, 0.16);

      // Red-dot optic on riser mount seated onto top rail
      m.box(0, 0.33, 0.25, 0.16, 0.08, 0.28, dark);
      m.box(0, 0.45, 0.25, 0.19, 0.18, 0.32, dark);
      m.box(0, 0.47, 0.41, 0.165, 0.14, 0.035, '#E8473A', { emi: 1.4 });

      // Free-float / quad handguard lofted forward from upper receiver
      loftZ(m, [
        { z: 1.00, y: 0.08, w: 0.30, h: 0.31, bevel: 0.36 },
        { z: 1.45, y: 0.08, w: 0.29, h: 0.30, bevel: 0.36 },
        { z: 1.90, y: 0.08, w: 0.28, h: 0.29, bevel: 0.36 },
      ], '#8A7A5A', { segs: 8, topCol: '#9D8C6B', botCol: '#6C5E44' });
      for (let k = 0; k < 4; k++) {
        m.box(0.145, 0.08, 1.14 + k * 0.21, 0.02, 0.09, 0.11, dark);
      }

      // Front sight post mounted cleanly onto top of handguard/barrel
      m.box(0, 0.24, 1.78, 0.055, 0.20, 0.065, dark);

      // Vertical foregrip attached to bottom of handguard
      loftCurve(
        m,
        [0, -0.06, 1.22],
        [0, -0.20, 1.25],
        [0, -0.34, 1.28],
        4,
        0.13, 0.11, 0.15, 0.13,
        dark,
        { segs: 6 }
      );

      addBarrel(1.88, 0.56, 0.09, 0.125, dark, true);

      // Curved STANAG magazine seated into magwell
      loftCurve(
        m,
        [0, -0.20, 0.46],
        [0, -0.50, 0.54],
        [0, -0.78, 0.65],
        5,
        0.21, 0.21, 0.28, 0.29,
        dark,
        { segs: 6, tipCol: steel }
      );

      addTriggerGroup(0.0, -0.15);
      addGrip(-0.12, dark, -0.15, -0.22, 0.60);

      // Buffer tube + telescoping tan stock + buttpad
      m.cyl(0, 0.05, -0.52, 0.135, 0.58, dark, { axis: 'z', seg: 10 });
      loftZ(m, [
        { z: -0.70, y: -0.02, w: 0.24, h: 0.36, bevel: 0.35 },
        { z: -0.96, y: -0.03, w: 0.26, h: 0.42, bevel: 0.35 },
        { z: -1.20, y: -0.04, w: 0.26, h: 0.44, bevel: 0.35 },
      ], tan, { segs: 8, topCol: shade(tan, 1.1), botCol: shade(tan, 0.75) });
      m.box(0, -0.04, -1.23, 0.27, 0.45, 0.06, dark);
      break;
    }

    case 'dmr': {
      // Ranger DMR: OD green precision receiver, long barrel + brake, scope, bipod, cheek-rest stock
      loftZ(m, [
        { z: -0.34, y: -0.05, w: 0.29, h: 0.36, bevel: 0.34 },
        { z: 0.35, y: -0.05, w: 0.30, h: 0.38, bevel: 0.34 },
        { z: 1.08, y: -0.05, w: 0.29, h: 0.36, bevel: 0.34 },
      ], od, { segs: 8, topCol: shade(od, 1.15), botCol: shade(od, 0.72) });

      loftZ(m, [
        { z: -0.36, y: 0.16, w: 0.26, h: 0.12, bevel: 0.35 },
        { z: 0.40, y: 0.16, w: 0.27, h: 0.12, bevel: 0.35 },
        { z: 1.12, y: 0.16, w: 0.26, h: 0.12, bevel: 0.35 },
      ], od, { segs: 8, topCol: shade(od, 1.15), botCol: shade(od, 0.72) });

      m.box(0.15, 0.10, 0.35, 0.02, 0.11, 0.38, dark);
      m.box(0.18, 0.10, 0.05, 0.12, 0.055, 0.055, steel);

      addRail(-0.30, 1.10, 0.23, 0.16);
      addScope(0.35, 0.26, 0.62, 1.48, 0.115);

      // Long precision handguard with cooling slots
      loftZ(m, [
        { z: 1.08, y: 0.06, w: 0.28, h: 0.29, bevel: 0.38 },
        { z: 1.60, y: 0.06, w: 0.27, h: 0.28, bevel: 0.38 },
        { z: 2.12, y: 0.06, w: 0.26, h: 0.27, bevel: 0.38 },
      ], od, { segs: 8, topCol: shade(od, 1.15), botCol: shade(od, 0.72) });
      for (let k = 0; k < 5; k++) {
        m.box(-0.14, 0.06, 1.20 + k * 0.20, 0.02, 0.11, 0.09, dark);
      }

      addBarrel(2.10, 1.24, 0.08, 0.12, dark, true);
      addBipod(1.92, -0.07, 0.56, 0.24);

      // Straight-ish marksman magazine seated into magwell
      loftCurve(
        m,
        [0, -0.18, 0.52],
        [0, -0.44, 0.54],
        [0, -0.70, 0.57],
        4,
        0.21, 0.21, 0.30, 0.31,
        dark,
        { segs: 6, tipCol: steel }
      );

      addTriggerGroup(0.0, -0.15);
      addGrip(-0.12, dark, -0.15, -0.26, 0.60);

      // Precision stock + adjustable cheek riser + buttpad
      loftZ(m, [
        { z: -0.32, y: -0.06, w: 0.27, h: 0.38, bevel: 0.36 },
        { z: -0.82, y: -0.10, w: 0.28, h: 0.48, bevel: 0.36 },
        { z: -1.34, y: -0.14, w: 0.29, h: 0.56, bevel: 0.36 },
      ], od, { segs: 8, topCol: shade(od, 1.15), botCol: shade(od, 0.72) });
      m.box(0, 0.15, -0.76, 0.23, 0.11, 0.48, dark);
      m.box(0, -0.15, -1.38, 0.30, 0.58, 0.08, dark);
      break;
    }

    case 'lmg': {
      // Hangar Saw LMG: heavy receiver, hinged feed cover, carry handle, ammo box + belt, bipod, barrel
      loftZ(m, [
        { z: -0.42, y: -0.05, w: 0.40, h: 0.48, bevel: 0.34 },
        { z: 0.35, y: -0.05, w: 0.42, h: 0.50, bevel: 0.34 },
        { z: 1.12, y: -0.05, w: 0.40, h: 0.48, bevel: 0.34 },
      ], '#3A3F46', { segs: 8, topCol: steel, botCol: dark });

      // Top feed cover + rear latch
      loftZ(m, [
        { z: -0.28, y: 0.24, w: 0.38, h: 0.13, bevel: 0.38 },
        { z: 0.16, y: 0.24, w: 0.39, h: 0.13, bevel: 0.38 },
        { z: 0.60, y: 0.24, w: 0.38, h: 0.13, bevel: 0.38 },
      ], metal, { segs: 8, topCol: steel, botCol: dark });
      m.box(0, 0.31, -0.24, 0.30, 0.06, 0.14, dark);

      addRail(0.65, 1.12, 0.22, 0.16);
      addSights(-0.22, 2.65, 0.24, 0.20);

      // Perforated heat shield / handguard ahead of receiver
      loftZ(m, [
        { z: 1.10, y: -0.05, w: 0.35, h: 0.36, bevel: 0.38 },
        { z: 1.50, y: -0.05, w: 0.35, h: 0.36, bevel: 0.38 },
        { z: 1.92, y: -0.05, w: 0.34, h: 0.35, bevel: 0.38 },
      ], dark, { segs: 8, topCol: metal, botCol: '#121316' });
      for (let k = 0; k < 5; k++) {
        m.cyl(0.18, -0.05, 1.16 + k * 0.17, 0.095, 0.03, steel, { axis: 'x', seg: 8 });
      }

      // Carry handle arch anchored on top of barrel/handguard
      loftCurve(
        m,
        [0, 0.14, 1.05],
        [0, 0.34, 1.30],
        [0, 0.14, 1.55],
        5,
        0.075, 0.075, 0.08, 0.08,
        dark,
        { segs: 6 }
      );

      addBarrel(1.90, 0.88, 0.08, 0.16, dark, false);
      m.cyl(0, 0.08, 2.86, 0.22, 0.28, steel, { axis: 'z', seg: 8 });

      // Side-mounted ammo box with top mounting lip + brass ammo belt feeding into receiver
      m.box(0.34, -0.24, 0.30, 0.42, 0.05, 0.68, '#4A4228');
      loftZ(m, [
        { z: -0.04, y: -0.54, w: 0.40, h: 0.56, bevel: 0.32, x: 0.34 },
        { z: 0.30, y: -0.54, w: 0.41, h: 0.57, bevel: 0.32, x: 0.34 },
        { z: 0.64, y: -0.54, w: 0.40, h: 0.56, bevel: 0.32, x: 0.34 },
      ], '#5A5030', { segs: 8, topCol: '#6C603A', botCol: '#3F3821' });
      for (let k = 0; k < 6; k++) {
        m.box(0.20, -0.18 + k * 0.048, 0.25 + k * 0.015, 0.15, 0.035, 0.09, '#C9A54A');
      }

      addTriggerGroup(0.0, -0.20);
      addGrip(-0.12, dark, -0.20, -0.22, 0.62);
      addBipod(2.25, -0.14, 0.72, 0.36);

      // Stock + buttpad joined to rear of receiver
      loftZ(m, [
        { z: -0.40, y: -0.10, w: 0.31, h: 0.46, bevel: 0.35 },
        { z: -0.82, y: -0.12, w: 0.32, h: 0.50, bevel: 0.35 },
        { z: -1.20, y: -0.13, w: 0.32, h: 0.52, bevel: 0.35 },
      ], '#3A3F46', { segs: 8, topCol: steel, botCol: dark });
      m.box(0, -0.14, -1.23, 0.34, 0.56, 0.08, dark);
      break;
    }
  }

  return m;
}
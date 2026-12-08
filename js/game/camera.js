// Over-the-shoulder-from-above shooter camera: perspective, a fixed compass heading (north up by default; hold the middle
// mouse button to turn it), smooth follow. Movement is defined in this camera's frame: W = away from the camera
// (up the screen), S = toward it, A/D = screen left/right — never tied to the way the character is facing.
import { perspective, lookAt, mul, invert } from '../engine/math.js';

export class ShooterCam {
  constructor() {
    this.yaw = 0;             // 0: the camera sits south of the player looking north (-z)
    this.pitch = 0.92;        // ~53° down (tilted back a little: you see further ahead)
    this.dist = 36; this.fov = 50 * Math.PI / 180;
    this.tx = 0; this.ty = 0; this.tz = 0; this.w = 1; this.h = 1;
    this.shake = 0; this.zoom = 1;
  }
  setSize(w, h) { this.w = w; this.h = h; }
  // unit vectors on the ground for "forward" (up the screen) and "right"
  forward() { return [-Math.sin(this.yaw), -Math.cos(this.yaw)]; }
  right() { return [Math.cos(this.yaw), -Math.sin(this.yaw)]; }
  follow(x, y, z, dt, snap = false) {
    const k = snap ? 1 : 1 - Math.exp(-dt * 9);
    this.tx += (x - this.tx) * k; this.ty += (y - this.ty) * k; this.tz += (z - this.tz) * k;
  }
  compute(t = 0) {
    const D = this.dist * this.zoom, cp = Math.cos(this.pitch), sp = Math.sin(this.pitch);
    let sx = 0, sz = 0;
    if (this.shake > 0.001) { sx = Math.sin(t * 73) * this.shake * 0.5; sz = Math.cos(t * 61) * this.shake * 0.5; }
    const tgt = [this.tx + sx, this.ty + 1.5, this.tz + sz];
    this.eye = [tgt[0] + Math.sin(this.yaw) * cp * D, tgt[1] + sp * D, tgt[2] + Math.cos(this.yaw) * cp * D];
    this.view = lookAt(this.eye, tgt, [0, 1, 0]);
    this.proj = perspective(this.fov, this.w / this.h, 2, 900);
    this.vp = mul(this.proj, this.view);
    this.ivp = invert(this.vp);
  }
  // world ray under a screen point
  ray(sx, sy) {
    const nx = (sx / this.w) * 2 - 1, ny = 1 - (sy / this.h) * 2, m = this.ivp;
    const un = (z) => { const w = m[3] * nx + m[7] * ny + m[11] * z + m[15]; return [(m[0] * nx + m[4] * ny + m[8] * z + m[12]) / w, (m[1] * nx + m[5] * ny + m[9] * z + m[13]) / w, (m[2] * nx + m[6] * ny + m[10] * z + m[14]) / w]; };
    const a = un(-1), b = un(1), d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = Math.hypot(d[0], d[1], d[2]);
    return { o: a, d: [d[0] / l, d[1] / l, d[2] / l] };
  }
  // where a ray meets the horizontal plane y = h
  plane(ray, h) {
    if (Math.abs(ray.d[1]) < 1e-6) return null;
    const t = (h - ray.o[1]) / ray.d[1]; if (t < 0) return null;
    return [ray.o[0] + ray.d[0] * t, h, ray.o[2] + ray.d[2] * t];
  }
  screen(x, y, z) {
    const m = this.vp;
    const cx = m[0] * x + m[4] * y + m[8] * z + m[12], cy = m[1] * x + m[5] * y + m[9] * z + m[13], cw = m[3] * x + m[7] * y + m[11] * z + m[15];
    return { x: (cx / cw * 0.5 + 0.5) * this.w, y: (1 - (cy / cw * 0.5 + 0.5)) * this.h, vis: cw > 0 };
  }
}

// Build 3e: the first-person camera for Survival. Same interface as ShooterCam (yaw, forward/right, follow, compute,
// ray, plane, screen), so the session, HUD and view code that read a camera work unchanged. The camera sits at the
// player's eyes; yaw uses ShooterCam's convention (0 looks north, -z); pitch is up/down (positive looks up).
export class FirstPersonCam {
  constructor() {
    this.yaw = 0; this.pitch = 0; this.fov = 75 * Math.PI / 180; this.zoom = 1;
    this.tx = 0; this.ty = 0; this.tz = 0; this.w = 1; this.h = 1; this.shake = 0;
    this.eyeH = FP_EYE; this.eyeNow = FP_EYE; this.bob = 0; this.bobAmt = 0; this.kick = 0;
    this.fp = true; this.near = 0.2; this.far = 900;   // (the body keeps the eye 0.95 from any wall: the near plane never reaches one)
  }
  setSize(w, h) { this.w = w; this.h = h; }
  forward() { return [-Math.sin(this.yaw), -Math.cos(this.yaw)]; }
  right() { return [Math.cos(this.yaw), -Math.sin(this.yaw)]; }
  // the full 3D look direction
  dir() { const cp = Math.cos(this.pitch); return [-Math.sin(this.yaw) * cp, Math.sin(this.pitch), -Math.cos(this.yaw) * cp]; }
  // first person: the camera is locked to the body (no smoothing), only the eye height eases (ducking under low floors)
  follow(x, y, z, dt, snap = false) { this.tx = x; this.ty = y; this.tz = z; if (snap) this.eyeNow = this.eyeH; }
  look(dx, dy) {
    this.yaw -= dx; this.pitch = Math.max(-1.45, Math.min(1.45, this.pitch - dy));
  }
  compute(t = 0, dt = 1 / 60) {
    this.eyeNow += (this.eyeH - this.eyeNow) * Math.min(1, dt * 12);
    let sy = 0, sp = 0;
    if (this.shake > 0.001) { sy = Math.sin(t * 73) * this.shake * 0.012; sp = Math.cos(t * 61) * this.shake * 0.012; }
    const bob = Math.sin(this.bob * 2) * 0.06 * this.bobAmt, sway = Math.cos(this.bob) * 0.04 * this.bobAmt;
    const yaw = this.yaw + sy, pitch = Math.max(-1.5, Math.min(1.5, this.pitch + sp + this.kick)), cp = Math.cos(pitch);
    const d = [-Math.sin(yaw) * cp, Math.sin(pitch), -Math.cos(yaw) * cp], r = [Math.cos(yaw), 0, -Math.sin(yaw)];
    this.eye = [this.tx + r[0] * sway, this.ty + this.eyeNow + bob, this.tz + r[2] * sway];
    this.look3 = d;
    this.view = lookAt(this.eye, [this.eye[0] + d[0], this.eye[1] + d[1], this.eye[2] + d[2]], [0, 1, 0]);
    const fov = this.fov * this.zoom, a = this.w / this.h;
    this.proj = perspective(fov, a, this.near, this.far);
    this.vp = mul(this.proj, this.view);
    this.ivp = invert(this.vp);
    // the hands and the held item: their own projection (a fixed field of view and a very close near plane), drawn
    // after the world with a cleared depth buffer, so they never poke into a wall you stand against
    this.vmVP = mul(perspective(70 * Math.PI / 180, a, 0.01, 12), this.view);
  }
  center() { return this.ray(this.w / 2, this.h / 2); }
  ray(sx, sy) { return ShooterCam.prototype.ray.call(this, sx, sy); }
  plane(ray, h) { return ShooterCam.prototype.plane.call(this, ray, h); }
  screen(x, y, z) { return ShooterCam.prototype.screen.call(this, x, y, z); }
}
export const FP_EYE = 3.25;   // eye height above the feet (the characters are about 4 units tall)

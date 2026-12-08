// Build 3e: touch controls for first-person Survival on phones and tablets. A joystick on the left moves you, dragging
// anywhere on the right half looks around, and buttons on the right fire, aim, jump, use (E), reload (R), swing (V),
// switch the held item and open the suitcase. While a panel is open, a tap acts as a click at that spot. Shown only
// on touch screens, only during Survival.
export class TouchControls {
  constructor(input) {
    this.inp = input; this.on = false; this.stick = null; this.lookId = null; this.lastLook = null;
    const root = this.root = document.createElement('div');
    root.id = 'touch'; root.className = 'hidden';
    root.innerHTML = `<div class="tstick"><div class="tknob"></div></div>
      <div class="tbtns">
        <button data-b="fire" class="big">FIRE</button><button data-b="aim">AIM</button><button data-b="jump">JUMP</button>
        <button data-b="KeyE">USE</button><button data-b="KeyR">RELOAD</button><button data-b="KeyV">SWING</button>
        <button data-b="next">NEXT</button><button data-b="Tab">BAG</button><button data-b="KeyB">PASS</button>
      </div>`;
    document.body.appendChild(root);
    this.base = root.querySelector('.tstick'); this.knob = root.querySelector('.tknob');
    const opt = { passive: false };
    // listen on the whole page (the overlay itself lets taps through, except its buttons)
    addEventListener('touchstart', (e) => { if (this.on) this.start(e); }, opt);
    addEventListener('touchmove', (e) => { if (this.on) this.move(e); }, opt);
    addEventListener('touchend', (e) => { if (this.on) this.end(e); }, opt);
    addEventListener('touchcancel', (e) => { if (this.on) this.end(e); }, opt);
  }
  static available() { return ('ontouchstart' in window) || (navigator.maxTouchPoints || 0) > 0; }
  show(on) { this.on = on; this.root.classList.toggle('hidden', !on); if (!on) this.reset(); }
  reset() { this.stick = null; this.lookId = null; this.inp.extMove = null; this.knob.style.transform = ''; this.inp.btn[0] = this.inp.btn[2] = false; for (const c of ['Space', 'KeyE', 'KeyR', 'KeyV', 'Tab', 'KeyB']) this.inp.keys.delete(c); }
  press(b, down, t) {
    const I = this.inp;
    if (b === 'fire') { I.btn[0] = down; if (down) I.btnHit[0] = true; return; }
    if (b === 'aim') { I.btn[2] = down; if (down) I.btnHit[2] = true; return; }
    if (b === 'next') { if (down) I.wheel += 1; return; }
    const code = b === 'jump' ? 'Space' : b;
    if (down) { I.keys.add(code); I.hit.add(code); } else I.keys.delete(code);
  }
  start(e) {
    if (this.inp.fpLook !== false || (e.target.closest && e.target.closest('#touch'))) e.preventDefault();
    for (const t of e.changedTouches) {
      const btn = t.target.closest && t.target.closest('button[data-b]');
      if (btn) { btn.classList.add('down'); btn.dataset.tid = t.identifier; this.press(btn.dataset.b, true); continue; }
      if (this.inp.fpLook === false) {   // a panel is open: the tap clicks whatever is under the finger
        this.inp.mx = t.clientX; this.inp.my = t.clientY; this.inp.btnHit[0] = true; continue;
      }
      if (t.clientX < innerWidth * 0.45 && !this.stick) { this.stick = { id: t.identifier, x: t.clientX, y: t.clientY }; this.base.style.left = (t.clientX - 60) + 'px'; this.base.style.top = (t.clientY - 60) + 'px'; this.base.classList.add('live'); }
      else if (this.lookId === null) { this.lookId = t.identifier; this.lastLook = [t.clientX, t.clientY]; }
    }
  }
  move(e) {
    if (this.stick || this.lookId !== null) e.preventDefault();
    for (const t of e.changedTouches) {
      if (this.stick && t.identifier === this.stick.id) {
        let dx = t.clientX - this.stick.x, dy = t.clientY - this.stick.y; const l = Math.hypot(dx, dy), m = 55;
        if (l > m) { dx *= m / l; dy *= m / l; }
        this.knob.style.transform = `translate(${dx}px, ${dy}px)`;
        this.inp.extMove = { x: dx / m, y: -dy / m };
      } else if (t.identifier === this.lookId) {
        const s = (this.inp.set.sens || 1) * 1.6;
        this.inp.lookX += (t.clientX - this.lastLook[0]) * s; this.inp.lookY += (t.clientY - this.lastLook[1]) * s;
        this.lastLook = [t.clientX, t.clientY];
      }
    }
  }
  end(e) {
    for (const t of e.changedTouches) {
      const btn = this.root.querySelector(`button[data-tid="${t.identifier}"]`);
      if (btn) { btn.classList.remove('down'); delete btn.dataset.tid; this.press(btn.dataset.b, false); continue; }
      if (this.stick && t.identifier === this.stick.id) { this.stick = null; this.inp.extMove = null; this.knob.style.transform = ''; this.base.classList.remove('live'); }
      if (t.identifier === this.lookId) this.lookId = null;
    }
  }
}

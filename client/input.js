export class Input {
  constructor(area, stick, knob) {
    this.dir = { x: 0, z: 0 };
    this.keys = new Set();
    this.id = null;
    this.enabled = false;
    this.stick = stick;
    this.knob = knob;
    area.addEventListener('pointerdown', e => {
      if (!this.enabled || this.id !== null || e.target !== area) return;
      this.id = e.pointerId;
      this.ox = e.clientX;
      this.oy = e.clientY;
      stick.hidden = false;
      stick.style.left = this.ox + 'px';
      stick.style.top = this.oy + 'px';
      area.setPointerCapture(e.pointerId);
    });
    area.addEventListener('pointermove', e => {
      if (e.pointerId !== this.id) return;
      let dx = e.clientX - this.ox, dy = e.clientY - this.oy;
      let distance = Math.hypot(dx, dy);
      if (distance > 48) {
        this.ox += dx * (distance - 48) / distance;
        this.oy += dy * (distance - 48) / distance;
        dx = e.clientX - this.ox;
        dy = e.clientY - this.oy;
        distance = 48;
        stick.style.left = this.ox + 'px';
        stick.style.top = this.oy + 'px';
      }
      knob.style.transform = `translate(calc(-50% + ${dx}px),calc(-50% + ${dy}px))`;
      const magnitude = distance < 6 ? 0 : Math.min(1, (distance - 6) / 42);
      this.dir = { x: distance ? dx / distance * magnitude : 0, z: distance ? dy / distance * magnitude : 0 };
    });
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
      area.addEventListener(type, e => { if (e.pointerId === this.id) this.reset(); });
    }
    window.addEventListener('keydown', e => {
      if (!this.enabled || e.ctrlKey || e.metaKey || e.altKey || /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName) || document.activeElement?.isContentEditable) return;
      const key = e.key.toLowerCase();
      if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'w', 'a', 's', 'd'].includes(key)) {
        this.keys.add(key);
        e.preventDefault();
      }
    });
    window.addEventListener('keyup', e => this.keys.delete(e.key.toLowerCase()));
    window.addEventListener('blur', () => this.reset());
    document.addEventListener('visibilitychange', () => { if (document.hidden) this.reset(); });
  }
  reset() {
    this.id = null;
    this.keys.clear();
    this.dir = { x: 0, z: 0 };
    this.stick.hidden = true;
    this.knob.style.transform = 'translate(-50%,-50%)';
  }
  get() {
    const x = (this.keys.has('d') || this.keys.has('arrowright') ? 1 : 0) - (this.keys.has('a') || this.keys.has('arrowleft') ? 1 : 0);
    const z = (this.keys.has('s') || this.keys.has('arrowdown') ? 1 : 0) - (this.keys.has('w') || this.keys.has('arrowup') ? 1 : 0);
    const distance = Math.hypot(x, z);
    return distance ? { x: x / distance, z: z / distance } : this.dir;
  }
}

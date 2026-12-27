// Placeholder 2D World so the shell can be built and tested. The 3D task replaces this file.
import { STATIONS, UNLOCKS, isOpen, padVisible } from '/shared/config.js';
export class World {
  constructor(canvas) { this.c = canvas; this.g = canvas.getContext('2d'); this.cam = { x: 0, z: 0 }; }
  setLocal(pid) { this.pid = pid; }
  resize(w, h, dpr) { this.w = w; this.h = h; this.d = dpr; this.c.width = w * dpr; this.c.height = h * dpr; }
  screenOf(x, y, z) { return { x: this.w / 2 + (x - this.cam.x) * 26, y: this.h / 2 + (z - this.cam.z) * 26 - y * 20, visible: true }; }
  events() {}
  render(V) {
    const g = this.g, me = V.players[this.pid]; if (me) this.cam = { x: me.x * 0.5, z: me.z };
    g.setTransform(this.d, 0, 0, this.d, 0, 0); g.fillStyle = '#9fd08a'; g.fillRect(0, 0, this.w, this.h);
    const dot = (o, r, f, t) => { const p = this.screenOf(o.x, 0, o.z); g.fillStyle = f; g.beginPath(); g.arc(p.x, p.y, r, 0, 7); g.fill(); g.fillStyle = '#222'; g.fillText(t || '', p.x - 12, p.y - r); };
    for (const id in STATIONS) { const s = STATIONS[id]; if (!isOpen(V, id)) continue; const p = this.screenOf(s.x, 0, s.z); g.fillStyle = s.type === 'pool' ? '#6cc' : '#a86'; g.fillRect(p.x - s.solid.w * 13, p.y - s.solid.d * 13, s.solid.w * 26, s.solid.d * 26); g.fillStyle = '#000'; g.fillText(id, p.x, p.y); }
    for (const id in UNLOCKS) if (padVisible(V, id)) dot(UNLOCKS[id].pad, 23, '#ffd', `${UNLOCKS[id].name} ${UNLOCKS[id].cost - (V.pads[id] || 0)}`);
    for (const q of V.guests) dot(q, 9, '#f8c', q.want ? `${q.want.item} ${q.want.got}/${q.want.qty}` : q.st);
    for (const h of V.helpers) dot(h, 9, '#88f', h.role);
    for (const id in V.players) dot(V.players[id], 12, '#c84', V.players[id].name + ' ' + V.players[id].carry.length);
  }
}

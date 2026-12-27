function angle(a, b, t) {
  return a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * t;
}
function entity(a, b, t) {
  if (!a) return b;
  return { ...b, x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t, ry: angle(a.ry || 0, b.ry || 0, t) };
}
class Interpolator {
  constructor(delay = 120) {
    this.delay = delay;
    this.frames = [];
  }
  push(S, now = performance.now()) {
    this.frames.push({ S, now });
    while (this.frames.length > 30) this.frames.shift();
  }
  view(now = performance.now()) {
    if (!this.frames.length) return null;
    const target = now - this.delay;
    while (this.frames.length > 2 && this.frames[1].now <= target) this.frames.shift();
    const a = this.frames[0], b = this.frames[1];
    if (!b) return a.S;
    const t = Math.max(0, Math.min(1, (target - a.now) / (b.now - a.now || 1)));
    const S = { ...b.S, players: {} };
    for (const id in b.S.players) S.players[id] = entity(a.S.players[id], b.S.players[id], t);
    for (const key of ["helpers", "guests"]) {
      const map = new Map(a.S[key].map((x) => [x.id, x]));
      S[key] = b.S[key].map((x) => entity(map.get(x.id), x, t));
    }
    return S;
  }
}
export {
  Interpolator,
  angle
};

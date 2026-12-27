// Walking and collisions, identical in the browser (prediction) and on the server (validation).
import { STATIONS, WORLD, PLAYER_RADIUS, isOpen } from './config.js';

// Pushes a circle out of walls and the solids of unlocked stations. Returns a new {x, z}.
export function resolve(S, x, z, r = PLAYER_RADIUS) {
  for (let pass = 0; pass < 2; pass++) {
    for (const id in STATIONS) {
      const s = STATIONS[id];
      if (!s.solid || !isOpen(S, id)) continue;
      const hw = s.solid.w / 2, hd = s.solid.d / 2;
      const dx = x - s.x, dz = z - s.z;
      const cx = Math.max(-hw, Math.min(hw, dx)), cz = Math.max(-hd, Math.min(hd, dz));
      const ox = dx - cx, oz = dz - cz, d2 = ox * ox + oz * oz;
      if (d2 >= r * r) continue;
      if (d2 > 1e-9) { const d = Math.sqrt(d2), k = (r - d) / d; x += ox * k; z += oz * k; }
      else { // centre inside the box: leave through the nearest side
        const px = hw - Math.abs(dx), pz = hd - Math.abs(dz);
        if (px < pz) x = s.x + (dx < 0 ? -1 : 1) * (hw + r); else z = s.z + (dz < 0 ? -1 : 1) * (hd + r);
      }
    }
    x = Math.max(WORLD.minX + r, Math.min(WORLD.maxX - r, x));
    z = Math.max(WORLD.minZ + r, Math.min(WORLD.maxZ - r, z));
  }
  return { x, z };
}

// dir: {x, z} with length 0..1 (joystick). Returns a new {x, z}.
export function walk(S, pos, dir, speed, dt) {
  const steps = Math.max(1, Math.ceil((speed * dt) / 0.25));
  let { x, z } = pos;
  for (let i = 0; i < steps; i++) ({ x, z } = resolve(S, x + (dir.x * speed * dt) / steps, z + (dir.z * speed * dt) / steps));
  return { x, z };
}

// Distance from a point to a station's solid box edge (0 inside).
export function distanceTo(stationId, x, z) {
  const s = STATIONS[stationId], hw = (s.solid?.w || 0) / 2, hd = (s.solid?.d || 0) / 2;
  return Math.hypot(Math.max(0, Math.abs(x - s.x) - hw), Math.max(0, Math.abs(z - s.z) - hd));
}

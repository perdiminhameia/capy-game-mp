// Walking and collisions, identical in the browser (prediction) and on the server (validation).
import { STATIONS, PLAYER_RADIUS, placeOf } from './config.js';

// Pushes a circle out of walls and the solids of unlocked stations. Returns a new {x, z}.
export function resolve(S, x, z, r = PLAYER_RADIUS) {
  const { stations, world } = placeOf(S);
  for (let pass = 0; pass < 2; pass++) {
    for (const id in stations) {
      const s = stations[id];
      if (!s.solid || s.unlock && !S.unlocked[s.unlock]) continue;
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
    x = Math.max(world.minX + r, Math.min(world.maxX - r, x));
    z = Math.max(world.minZ + r, Math.min(world.maxZ - r, z));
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

// Distance from a point to a station's solid box edge (0 inside). `stations`: those of the place.
export function distanceTo(stationId, x, z, stations = STATIONS) {
  const s = stations[stationId], hw = (s.solid?.w || 0) / 2, hd = (s.solid?.d || 0) / 2;
  return Math.hypot(Math.max(0, Math.abs(x - s.x) - hw), Math.max(0, Math.abs(z - s.z) - hd));
}

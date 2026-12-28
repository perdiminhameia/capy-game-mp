// The local player's own position: moves at once with the thumb, and agrees with the server in the end.
import { PLACES, playerSpeed } from '/shared/config.js';
import { walk, resolve } from '/shared/move.js';

const SEND_EVERY = 1 / 15;
const SETTLE = 0.05;        // metres: closer than this counts as agreeing

export class Predictor {
  constructor(send) {
    this.send = send;
    this.pos = null;
    this.moving = false;
  }

  place(player) {
    this.pos = { x: player.x, z: player.z };
    this.ry = player.ry || 0;
    this.moving = false;
    this.still = 0;
    this.sinceSend = 0;
    this.apart = 0;
  }

  // S: the newest server state; dir: the joystick; dt in seconds. Returns whether the player walks.
  update(S, server, dir, dt) {
    const speed = playerSpeed(S);
    const was = this.moving;
    this.moving = Math.hypot(dir.x, dir.z) > 0.01;
    this.sinceSend += dt;
    this.still = this.moving ? 0 : this.still + dt;
    if (this.moving) {
      this.pos = walk(S, this.pos, dir, speed, dt);
      this.ry = Math.atan2(dir.x, dir.z);
    }
    // Also while standing: a building may have appeared here.
    const free = resolve(S, this.pos.x, this.pos.z);
    const pushed = Math.hypot(free.x - this.pos.x, free.z - this.pos.z) > 1e-5;
    this.pos = free;

    let settling = false;
    if (server) {
      const dx = server.x - this.pos.x, dz = server.z - this.pos.z, gap = Math.hypot(dx, dz);
      if (this.moving) {
        // Some distance is normal (the server hears of a step later); a lasting large one means it refused our steps.
        this.apart = gap > 1.5 + speed * 0.35 ? this.apart + dt : 0;
        if (this.apart > 0.5) this.ease(S, server, dt);
      } else if (gap > SETTLE && this.still > 0.25) {
        // First repeat where we stand, the server walks there; if it still disagrees, it is right.
        if (this.still < 1.2) settling = true;
        else this.ease(S, server, dt);
      }
    }
    if ((this.moving && this.sinceSend >= SEND_EVERY) || this.moving !== was || pushed || (settling && this.sinceSend >= 0.1)) {
      this.send({ t: 'move', in: Object.hasOwn(PLACES, S.place) ? S.place : 'spring', x: this.pos.x, z: this.pos.z, ry: this.ry, moving: this.moving });
      this.sinceSend = 0;
    }
    return this.moving;
  }

  // Slides to where the server has us; if a building is in the way, goes there at once.
  ease(S, server, dt) {
    const dx = server.x - this.pos.x, dz = server.z - this.pos.z, k = Math.min(1, dt * 8);
    const next = resolve(S, this.pos.x + dx * k, this.pos.z + dz * k);
    const left = Math.hypot(server.x - next.x, server.z - next.z);
    const progress = Math.hypot(dx, dz) - left;
    this.pos = progress > left * k * 0.3 ? next : { x: server.x, z: server.z };
  }
}

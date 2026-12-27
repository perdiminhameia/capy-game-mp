import { test } from "node:test";
import assert from "node:assert/strict";
import { angle, Interpolator } from "../client/interp.js";
import { early } from "./fixtures.js";
test("interpolation and shortest heading around the seam", () => {
  assert.ok(Math.abs(angle(Math.PI - 0.1, -Math.PI + 0.1, 0.5) - Math.PI) < 1e-8);
  let i = new Interpolator(120), a = early(), b = structuredClone(a);
  b.players.p1.x = 10;
  b.players.p1.ry = Math.PI - 0.1;
  a.players.p1.ry = -Math.PI + 0.1;
  i.push(a, 100);
  i.push(b, 200);
  let v = i.view(270);
  assert.equal(v.players.p1.x, 5);
  assert.ok(Math.abs(Math.abs(v.players.p1.ry) - Math.PI) < 1e-8);
});

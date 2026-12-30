import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
const hooks = registerHooks({ resolve(id, ctx, next) {
  const file = id === 'three' ? 'three.min.js' : id.startsWith('three/addons/') ? id.slice(6) : null;
  return next(file ? new URL(`../client/vendor/${file}`, import.meta.url).href : id, ctx);
} });
const [{ AUTUMN_CREATURES, AUTUMN_TOP }, { guest }, { BONE: B }] = await Promise.all([
  import('../client/world/autumn-creatures.js'), import('../client/world/animals.js'), import('../client/world/kit.js'),
]).finally(() => hooks.deregister());
const reference = guest('fox'), meshes = Object.entries(AUTUMN_CREATURES).map(([id, make]) => [id, make()]);
test('catalogue and meshes are distinct', () => {
  assert.deepEqual(Object.keys(AUTUMN_TOP).sort(), Object.keys(AUTUMN_CREATURES).sort());
  for (const id of ['sheep', 'owl', 'deer', 'squirrel', 'porcupine', 'guineafowl', 'gralha', 'cutia', 'gamba', 'burrinho']) assert.ok(AUTUMN_CREATURES[id], id);
  for (const [i, [id, g]] of meshes.entries()) for (const [other, h] of meshes.slice(i + 1)) assert.notDeepEqual(g.attributes.position.array, h.attributes.position.array, `${id}, ${other}`);
});
for (const [id, g] of meshes) test(`${id}: grounded, rigged and within budget`, t => {
  assert.deepEqual(Object.keys(g.attributes).sort(), Object.keys(reference.attributes).sort());
  for (const [name, a] of Object.entries(g.attributes)) {
    assert.equal(a.count, g.attributes.position.count); assert.equal(a.itemSize, reference.attributes[name].itemSize);
    assert.equal(a.array.constructor, reference.attributes[name].array.constructor); assert.ok(a.array.every(Number.isFinite));
  }
  const n = g.index.count / 3; t.diagnostic(`${n} triangles`); assert.ok(n <= (['gralha', 'cutia', 'gamba', 'burrinho'].includes(id) ? 1200 : 1100) && Number.isInteger(n) && n > 0);
  assert.ok(g.index.array.every(i => i < g.attributes.position.count));
  assert.ok(g.userData.casting > 0 && g.userData.casting < g.index.count);
  g.computeBoundingBox(); assert.ok(Math.abs(g.boundingBox.min.y) < .015); assert.ok(g.boundingBox.max.y < 1.75);
  assert.ok(AUTUMN_TOP[id] >= .9 && AUTUMN_TOP[id] <= g.boundingBox.max.y + .05);
  const rig = g.attributes.aRig, bones = new Set(); for (let i = 0; i < rig.count; i++) bones.add(rig.getX(i));
  for (const bone of [B.none, B.head, B.legL, B.legR, ...(id === 'gralha' ? [B.wingL, B.wingR] : [B.armL, B.armR]), ...(id === 'cutia' ? [] : [B.tail]), B.ear, B.eye, B.joy]) assert.ok(bones.has(bone), `bone ${bone}`);
});

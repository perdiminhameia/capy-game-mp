import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';

// Same import map as the browser, and only the Canvas2D calls are stubbed out.
const hooks = registerHooks({ resolve(id, ctx, next) {
  const file = id === 'three' ? 'client/vendor/three.min.js' : id.startsWith('three/addons/') ? `client/vendor/${id.slice(6)}` : id.startsWith('/shared/') ? id.slice(1) : null;
  return next(file ? new URL(`../${file}`, import.meta.url).href : id, ctx);
} });
const [THREE, { Autumn, AUTUMN_LIGHT }, { makeLook }, { clearKit }, { World }] = await Promise.all([
  import('three'), import('../client/world/autumn.js'), import('../client/world/shading.js'), import('../client/world/kit.js'), import('../client/world.js'),
]).finally(() => hooks.deregister());

const bounds = { minX: -9.5, maxX: 9.5, minZ: -19.4, maxZ: 13 }, gate = { x: 0, z: 15.5 };
const paint = [], gradient = { addColorStop() {} }, ctx = new Proxy({}, { get: (_, k) => (...args) => {
  assert.ok(args.every((v) => typeof v !== 'number' || Number.isFinite(v)), `nonfinite canvas ${String(k)}`);
  paint.push(k); return gradient;
} });
const canvases = [], doc = globalThis.document, scene = new THREE.Group(), look = makeLook();
let autumn;
try {
  globalThis.document = { createElement(name) {
    assert.equal(name, 'canvas'); const c = { getContext: (kind) => { assert.equal(kind, '2d'); return ctx; } }; canvases.push(c); return c;
  } };
  autumn = new Autumn(scene, look, { world: bounds, gate, stations: { oven: { x: -6.6, z: -2.5, solid: { w: 2.4, d: 1.8 } } } });
} finally { globalThis.document = doc; clearKit(); }

const meshes = []; scene.traverse((m) => { if (m.isMesh) meshes.push(m); });
const ground = meshes.find((m) => m.material.map), leaves = autumn.leaves, scenery = meshes.filter((m) => m !== leaves);

test('one painted, walkable ground receives shadows; one small GPU batch carries the leaves', () => {
  assert.equal(canvases.length, 1);
  assert.equal(meshes.filter((m) => m.material.map).length, 1);
  assert.equal(ground.material.map.image, canvases[0]);
  assert.equal(ground.material.map.colorSpace, THREE.SRGBColorSpace);
  assert.ok(paint.includes('clip') && paint.includes('createRadialGradient') && paint.includes('quadraticCurveTo'));
  assert.equal(ground.receiveShadow, true); assert.equal(ground.castShadow, false);
  assert.ok(leaves.geometry.isInstancedBufferGeometry && leaves.geometry.instanceCount <= 40);
  assert.equal(leaves.material.uniforms.uTime, look.time);
  const at = new THREE.Vector3(2, 0, 3), uniform = leaves.material.uniforms.uAt.value;
  autumn.update(at); assert.equal(leaves.material.uniforms.uAt.value, uniform); assert.ok(uniform.equals(at));
  assert.notEqual(uniform, at); assert.equal(leaves.castShadow, false);
  assert.ok(AUTUMN_LIGHT.low > 0.65 && AUTUMN_LIGHT.low <= 1);
});

test('even with no frustum culling, scenery and its shadow parts meet the hard budget', (t) => {
  let calls = 0, triangles = 0;
  for (const m of meshes) {
    const g = m.geometry, count = m === leaves ? g.instanceCount : 1;
    assert.ok(g.attributes.position.array.every(Number.isFinite), m.name);
    const main = g.index.count / 3 * count, shadow = m.castShadow ? g.userData.casting / 3 : 0;
    calls += m.castShadow ? 2 : 1; triangles += main + shadow;
    if (m.isInstancedMesh) {
      assert.equal(m.material, look.plain, m.name);
      assert.equal(m.frustumCulled, true, m.name);
      assert.ok(m.boundingSphere && Number.isFinite(m.boundingSphere.radius), m.name);
      assert.equal(m.count, 1);
    }
    if (m.castShadow) {
      assert.ok(shadow > 0 && shadow < main, `${m.name} should cast only its large parts`);
      m.onBeforeShadow(); assert.equal(g.drawRange.count, shadow * 3);
      m.onAfterShadow(); assert.equal(g.drawRange.count, Infinity);
    }
    t.diagnostic(`${m.name}: ${main} visible + ${shadow} shadow triangles`);
  }
  t.diagnostic(`${calls} calls, ${triangles} triangles (all sections)`);
  assert.ok(calls <= 16 && triangles <= 26000, `${calls} calls, ${triangles} triangles (all sections)`);
});

// Clip the actual triangle, not just its vertices: an overhang or a beam cutting through the bounds also fails.
function clip(poly, axis, threshold, sign) {
  const inside = (p) => (p[axis] - threshold) * sign >= 0;
  const out = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length], aa = inside(a), bb = inside(b);
    if (aa) out.push(a);
    if (aa !== bb) { const f = (threshold - a[axis]) / (b[axis] - a[axis]); out.push(a.map((v, j) => v + (b[j] - v) * f)); }
  }
  return out;
}

test('no static triangle above half a metre enters the walking area', () => {
  scene.updateMatrixWorld(true);
  const v = new THREE.Vector3(), m4 = new THREE.Matrix4(), m = new THREE.Matrix4();
  for (const o of scenery) {
    const p = o.geometry.attributes.position, ix = o.geometry.index;
    m.copy(o.matrixWorld); if (o.isInstancedMesh) { o.getMatrixAt(0, m4); m.multiply(m4); }
    const points = Array.from({ length: p.count }, (_, i) => v.fromBufferAttribute(p, i).applyMatrix4(m).toArray());
    for (let i = 0; i < ix.count; i += 3) {
      let poly = [points[ix.getX(i)], points[ix.getX(i + 1)], points[ix.getX(i + 2)]];
      for (const [axis, edge, sign] of [[1, 0.50001, 1], [0, bounds.minX, 1], [0, bounds.maxX, -1], [2, bounds.minZ, 1], [2, bounds.maxZ, -1]]) poly = clip(poly, axis, edge, sign);
      assert.equal(poly.length, 0, `${o.name}: ${JSON.stringify(poly)}`);
    }
  }
});

test('close views remove near obstructions but keep the land and northern backdrop', () => {
  const find = (name) => meshes.find((m) => m.name === name);
  autumn.openFront(-19);
  assert.equal(find('gate').visible, false); assert.equal(find('west 3').visible, false);
  assert.equal(find('barn').visible, true); assert.equal(find('hills').visible, true); assert.equal(ground.visible, true);
  autumn.openFront(-4);
  assert.equal(find('east 1').visible, true); assert.equal(find('east 2').visible, false); assert.equal(find('east 3').visible, false);
  autumn.openFront(13); assert.equal(find('east 2').visible, true); assert.equal(find('gate').visible, false);
  autumn.openFront(null); assert.ok(meshes.every((m) => m.visible));
});

test('World.release disposes all autumn resources without disposing the shared look', () => {
  const expected = new Set([ground.material.map]);
  for (const m of meshes) {
    expected.add(m.geometry); if (m.isInstancedMesh) expected.add(m);
    if (m.material !== look.plain) expected.add(m.material);
  }
  const disposed = new Set();
  for (const r of [...expected, look.plain, look.rigged, look.riggedDepth]) r.addEventListener('dispose', () => { assert.ok(!disposed.has(r), 'disposed twice'); disposed.add(r); });
  World.prototype.release.call({ look }, scene);
  assert.deepEqual(disposed, expected);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
const hooks = registerHooks({ resolve(id, ctx, next) { const file = id === 'three' ? 'three.min.js' : id.startsWith('three/addons/') ? id.slice(6) : null; return next(file ? new URL(`../client/vendor/${file}`, import.meta.url).href : id, ctx); } });
const [{ AUTUMN_COUNTERS, COUNTER_SLOTS, BENCH_BOARD, OVEN_SPOTS }, { BONE }, THREE] = await Promise.all([import('../client/world/autumn-counters.js'), import('../client/world/kit.js'), import('three')]); hooks.deregister();
const sizes = { smokehouse:[2,1.8], press:[1.8,1.4], pot:[1.8,1.4], dough:[2,1.4], dairy:[2.4,1.8], bed:[2.2,1.4], bench:[2.2,1.4], oven:[2.4,1.8] };
const meshes = {};
for (const [id, [make, rig]] of Object.entries(AUTUMN_COUNTERS)) test(`${id}: geometry and budget`, t => {
 const g = meshes[id] = make(), n = g.attributes.position.count, count = g.index.count / 3;
 assert.ok(count > 0 && count <= (id === 'oven' ? 1100 : 900)); t.diagnostic(`${count} triangles`);
 for (const a of Object.values(g.attributes)) { assert.equal(a.count,n); assert.ok(a.array.every(Number.isFinite)); }
 for (const name of ['position','normal','color','aTint']) assert.ok(g.attributes[name]);
 assert.equal(!!g.attributes.aRig,rig); assert.ok(g.index.array.every(i => i < n)); assert.ok(g.userData.casting > 0);
 g.computeBoundingBox(); const {min,max} = g.boundingBox, [w,d] = sizes[id];
 assert.ok(min.y >= -0.001 && min.y < 0.02); assert.ok(min.x >= -w/2-0.001 && max.x <= w/2+0.001 && min.z >= -d/2-0.001 && max.z <= d/2+0.001, `${JSON.stringify(g.boundingBox)}`);
 if (id === 'smokehouse') assert.ok(max.y <= 2.3);
 if (rig) assert.ok(g.attributes.aRig.array.some((v,i) => i % 4 === 0 && v !== BONE.none));
});
test('catalogue, slots, board and oven shelves', () => {
 assert.deepEqual(Object.keys(AUTUMN_COUNTERS).sort(),Object.keys(sizes).sort());
 for (const [id, slots] of Object.entries(COUNTER_SLOTS)) { assert.equal(slots.length,6); for (const [x,y,z] of slots) { assert.ok(y>0 && Math.abs(x)+0.225 <= sizes[id][0]/2 && Math.abs(z)+0.225 <= sizes[id][1]/2); } }
 assert.deepEqual(Object.keys(COUNTER_SLOTS).sort(),['bed','dairy','dough','smokehouse']);
 assert.ok(BENCH_BOARD[3] >= 0.25 && BENCH_BOARD[1] > 0);
 for (const side of ['in','out']) { assert.equal(OVEN_SPOTS[side].length,4); for (const [x,y,z] of OVEN_SPOTS[side]) assert.ok(y>0 && Math.abs(x)+0.25 <= 1.2 && Math.abs(z)+0.25 <= 0.9); }
 const entries = Object.entries(meshes); for (let i=0;i<entries.length;i++) for (let j=i+1;j<entries.length;j++) assert.notDeepEqual(entries[i][1].attributes.position.array,entries[j][1].attributes.position.array);
});

test('oven mouth is open behind the front arch', () => {
 const mesh = new THREE.Mesh(AUTUMN_COUNTERS.oven[0](), new THREE.MeshBasicMaterial({side: THREE.DoubleSide}));
 const ray = new THREE.Raycaster(new THREE.Vector3(0, .9, 2), new THREE.Vector3(0, 0, -1));
 const hits = ray.intersectObject(mesh);
 assert.ok(hits.length && hits[0].point.z < .4, `mouth is blocked at ${hits[0]?.point.z}`);
 mesh.geometry.dispose(); mesh.material.dispose();
});

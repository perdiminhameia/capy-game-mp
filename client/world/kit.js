// Modelling kit: rounded primitives merged into vertex-coloured geometry, and the instanced batches that draw them.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/RoundedBoxGeometry.js';
import { mergeVertices } from 'three/addons/BufferGeometryUtils.js';

const cache = new Map();
const memo = (key, make) => { let g = cache.get(key); if (!g) cache.set(key, (g = make())); return g; };
export const clearKit = () => cache.clear();   // the primitives are only needed while modelling
let fine = 1;
export const setFineness = (k) => { fine = k; };   // more facets for close-up art (scripts/shot-art.mjs); the game stays at 1

const weld = (g) => {
  g.deleteAttribute('uv'); g.deleteAttribute('normal');
  g = mergeVertices(g, 1e-4); g.computeVertexNormals(); return g;
};

// Superellipsoid: n = 2 is a ball, 4 a soft box. `f(v)` may reshape the vertices (then nothing is shared).
export function blob(rx, ry = rx, rz = rx, { n = 2, w = 12, h = 8, f } = {}) {
  w = Math.round(w * fine); h = Math.round(h * fine);
  const make = () => {
    const g = new THREE.SphereGeometry(1, w, h), p = g.attributes.position, v = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i).normalize();
      v.divideScalar((Math.abs(v.x) ** n + Math.abs(v.y) ** n + Math.abs(v.z) ** n) ** (1 / n));
      v.x *= rx; v.y *= ry; v.z *= rz;
      if (f) f(v);
      p.setXYZ(i, v.x, v.y, v.z);
    }
    return weld(g);
  };
  return f ? make() : memo(`b${rx},${ry},${rz},${n},${w},${h}`, make);
}
export const rbox = (w, h, d, r = 0.06, seg = 1) => memo(`r${w},${h},${d},${r},${seg}`, () => {
  if (seg < 2) return softBox(w / 2, h / 2, d / 2, Math.min(r, w / 2, h / 2, d / 2));
  const g = new RoundedBoxGeometry(w, h, d, seg, r); g.deleteAttribute('uv'); return mergeVertices(g, 1e-4);
});
// A chamfered box whose normals make it look rounded: 24 vertices, 44 triangles.
function softBox(hw, hh, hd, r) {
  const half = [hw, hh, hd], pos = [], nor = [], idx = [], signs = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
  const id = (axis, s, a, b) => (axis * 2 + (s > 0 ? 1 : 0)) * 4 + signs.findIndex(([p, q]) => p === a && q === b);
  for (let axis = 0; axis < 3; axis++) for (const s of [-1, 1]) for (const [a, b] of signs) {
    const p = [0, 0, 0], n = [0, 0, 0], u = (axis + 1) % 3, v = (axis + 2) % 3; p[axis] = s * half[axis]; p[u] = a * (half[u] - r); p[v] = b * (half[v] - r); n[axis] = s; pos.push(...p); nor.push(...n);
  }
  const tri = (a, b, c) => {
    const P = (i, k) => pos[i * 3 + k], u = [0, 1, 2].map((k) => P(b, k) - P(a, k)), v = [0, 1, 2].map((k) => P(c, k) - P(a, k));
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], out = n[0] * (P(a, 0) + P(b, 0) + P(c, 0)) + n[1] * (P(a, 1) + P(b, 1) + P(c, 1)) + n[2] * (P(a, 2) + P(b, 2) + P(c, 2));
    if (out >= 0) idx.push(a, b, c); else idx.push(a, c, b);
  };
  const quad = (a, b, c, d) => { tri(a, b, c); tri(a, c, d); };
  for (let i = 0; i < 24; i += 4) quad(i, i + 1, i + 2, i + 3);
  for (let axis = 0; axis < 3; axis++) for (const s of [-1, 1]) for (const a of [-1, 1]) { const u = (axis + 1) % 3; quad(id(axis, s, a, -1), id(axis, s, a, 1), id(u, a, 1, s), id(u, a, -1, s)); }
  for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) tri(id(0, x, y, z), id(1, y, z, x), id(2, z, x, y));
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setIndex(idx); return g;
}
// A sharp box, 12 triangles: for small parts whose edges nobody sees.
export const box = (w, h, d) => memo(`x${w},${h},${d}`, () => new THREE.BoxGeometry(w, h, d));
export const cyl = (rt, rb, h, seg = 10, open = false) => memo(`c${rt},${rb},${h},${seg},${open},${fine}`, () => new THREE.CylinderGeometry(rt, rb, h, seg * fine, 1, open));
export const disc = (r, seg = 10) => memo(`d${r},${seg}`, () => new THREE.CircleGeometry(r, seg));
export const torus = (r, t, seg = 14, tube = 5, arc = Math.PI * 2) => memo(`t${r},${t},${seg},${tube},${arc},${fine}`, () => new THREE.TorusGeometry(r, t, tube * fine, seg * fine, arc));
export const lathe = (pts, seg = 12) => memo(`l${pts},${seg},${fine}`, () => new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), seg * fine));
export const plane = (w, h) => memo(`p${w},${h}`, () => new THREE.PlaneGeometry(w, h));
export const roundShape = (hw, hd, r) => {
  const s = new THREE.Shape();
  s.moveTo(-hw + r, -hd); s.lineTo(hw - r, -hd); s.absarc(hw - r, -hd + r, r, -Math.PI / 2, 0); s.lineTo(hw, hd - r);
  s.absarc(hw - r, hd - r, r, 0, Math.PI / 2); s.lineTo(-hw + r, hd); s.absarc(-hw + r, hd - r, r, Math.PI / 2, Math.PI);
  s.lineTo(-hw, -hd + r); s.absarc(-hw + r, -hd + r, r, Math.PI, Math.PI * 1.5); return s;
};

// Bones understood by the shader (shading.js).
export const BONE = { none: 0, legL: 1, legR: 2, armL: 3, armR: 4, head: 5, tail: 6, ear: 7, spinY: 8, spinX: 9, piston: 10, sway: 11, eye: 12, joy: 13, wingL: 14, wingR: 15, frond: 16 };

const _m = new THREE.Matrix4(), _n = new THREE.Matrix3(), _q = new THREE.Quaternion(), _e = new THREE.Euler();
const _p = new THREE.Vector3(), _s = new THREE.Vector3(), _v = new THREE.Vector3(), _c = new THREE.Color();

export class Builder {
  constructor() { this.pos = []; this.nor = []; this.col = []; this.tint = []; this.rig = []; this.idx = []; this.stack = null; this.casting = 0; }
  // What is added from here on casts no shadow: details that lie on the rest, so the shadow pass need not draw them.
  details() { this.casting = this.idx.length; return this; }
  // Parts added inside `fn` are placed relative to this transform.
  group(p, r, s, fn) {
    const keep = this.stack;
    const m = new THREE.Matrix4().compose(new THREE.Vector3(...p), new THREE.Quaternion().setFromEuler(new THREE.Euler(...r)), new THREE.Vector3(s, s, s));
    this.stack = keep ? keep.clone().multiply(m) : m; fn(this); this.stack = keep; return this;
  }
  // color: hex, or (x, y, z) => hex. o: p position, r rotation, s scale, b bone, v pivot, t tint, k brightness.
  add(geo, color, { p = [0, 0, 0], r = [0, 0, 0], s = 1, b = 0, v = [0, 0, 0], t = 0, k = 1 } = {}) {
    const base = this.pos.length / 3, P = geo.attributes.position, N = geo.attributes.normal;
    _s.set(...(typeof s === 'number' ? [s, s, s] : s));
    _m.compose(_p.set(...p), _q.setFromEuler(_e.set(...r)), _s);
    if (this.stack) _m.premultiply(this.stack);
    _n.getNormalMatrix(_m);
    if (typeof color !== 'function') _c.set(color);
    for (let i = 0; i < P.count; i++) {
      _v.fromBufferAttribute(P, i).applyMatrix4(_m);
      this.pos.push(_v.x, _v.y, _v.z);
      if (typeof color === 'function') _c.set(color(_v.x, _v.y, _v.z));
      _v.fromBufferAttribute(N, i).applyMatrix3(_n).normalize();
      this.nor.push(_v.x, _v.y, _v.z);
      this.col.push(_c.r * k, _c.g * k, _c.b * k); this.tint.push(t); this.rig.push(b, v[0], v[1], v[2]);
    }
    if (geo.index) for (let i = 0; i < geo.index.count; i++) this.idx.push(base + geo.index.getX(i));
    else for (let i = 0; i < P.count; i++) this.idx.push(base + i);
    return this;
  }
  // The same part on both sides; bones come in left/right pairs.
  pair(geo, color, o = {}) {
    const [x, y, z] = o.p, r = o.r || [0, 0, 0], v = o.v || [0, 0, 0];
    this.add(geo, color, o);
    return this.add(geo, color, { ...o, p: [-x, y, z], r: [r[0], -r[1], -r[2]], v: [-v[0], v[1], v[2]], b: o.b === BONE.legL || o.b === BONE.armL || o.b === BONE.wingL ? o.b + 1 : o.b });
  }
  // ao darkens the parts near the ground (between y0 and y1), which settles things on it.
  build({ ao = 0, y0 = 0, y1 = 1, rig = false } = {}) {
    const g = new THREE.BufferGeometry();
    if (ao) for (let i = 0; i < this.pos.length; i += 3) {
      const a = Math.max(0, Math.min(1, (this.pos[i + 1] - y0) / (y1 - y0))), k = 1 - ao * (1 - a * a * (3 - 2 * a));
      this.col[i] *= k; this.col[i + 1] *= k; this.col[i + 2] *= k;
    }
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute('aTint', new THREE.Float32BufferAttribute(this.tint, 1));
    if (rig) g.setAttribute('aRig', new THREE.Float32BufferAttribute(this.rig, 4));
    g.setIndex(this.idx); g.userData.casting = this.casting; return g;
  }
}
// Keeps a mesh's details out of the shadow pass; `before` and `after` run with it.
export function shadowParts(mesh, before, after) {
  const g = mesh.geometry, part = g.userData.casting;
  if (!part && !before) return;
  mesh.onBeforeShadow = () => { if (before) before(); if (part) g.drawRange.count = part; };
  mesh.onAfterShadow = () => { if (after) after(); if (part) g.drawRange.count = Infinity; };
}

// All copies of one model, rewritten every frame: begin(), push()…, end(). One draw call (plus one for the shadow).
export class Batch {
  constructor(scene, geo, look, max, { rig = false, cast = true, receive = true } = {}) {
    const mesh = this.mesh = new THREE.InstancedMesh(geo, rig ? look.rigged : look.plain, max);
    if (rig) mesh.customDepthMaterial = look.riggedDepth;
    mesh.frustumCulled = false; mesh.matrixAutoUpdate = false; mesh.castShadow = cast; mesh.receiveShadow = receive;
    mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(max * 3).fill(1), 3);
    this.attrs = [mesh.instanceMatrix, mesh.instanceColor];
    if (rig) {
      geo.setAttribute('iAnim', new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4));
      geo.setAttribute('iMisc', new THREE.InstancedBufferAttribute(new Float32Array(max * 2), 2));
      this.a = geo.attributes.iAnim.array; this.b = geo.attributes.iMisc.array;
      this.attrs.push(geo.attributes.iAnim, geo.attributes.iMisc);
    }
    for (const a of this.attrs) { a.setUsage(THREE.DynamicDrawUsage); a.range = { start: 0, count: 0 }; }
    this.m = mesh.instanceMatrix.array; this.c = mesh.instanceColor.array;
    this.max = max; this.n = 0; mesh.count = 0; mesh.visible = false; scene.add(mesh);
    // `casters` limits the shadow pass to the copies pushed first
    this.casters = -1; shadowParts(mesh, () => { if (this.casters >= 0) mesh.count = Math.min(this.casters, this.n); }, () => { mesh.count = this.n; });
  }
  begin() { this.n = 0; }
  push(x, y, z, ry = 0, rx = 0, rz = 0, sx = 1, sy = sx, sz = sx) {
    if (this.n >= this.max) return this;
    const m = this.m, i = this.n * 16, c = this.n++ * 3;
    const cy = Math.cos(ry), sy_ = Math.sin(ry), cx = Math.cos(rx), sx_ = Math.sin(rx), cz = Math.cos(rz), sz_ = Math.sin(rz);
    m[i] = (cy * cz + sy_ * sx_ * sz_) * sx; m[i + 1] = cx * sz_ * sx; m[i + 2] = (-sy_ * cz + cy * sx_ * sz_) * sx; m[i + 3] = 0;
    m[i + 4] = (-cy * sz_ + sy_ * sx_ * cz) * sy; m[i + 5] = cx * cz * sy; m[i + 6] = (sy_ * sz_ + cy * sx_ * cz) * sy; m[i + 7] = 0;
    m[i + 8] = sy_ * cx * sz; m[i + 9] = -sx_ * sz; m[i + 10] = cy * cx * sz; m[i + 11] = 0;
    m[i + 12] = x; m[i + 13] = y; m[i + 14] = z; m[i + 15] = 1;
    this.c[c] = this.c[c + 1] = this.c[c + 2] = 1;
    return this;
  }
  // Both apply to the copy pushed last.
  color(col) { const i = this.n * 3 - 3; this.c[i] = col.r; this.c[i + 1] = col.g; this.c[i + 2] = col.b; return this; }
  anim(phase, walk, arms, nod, joy = 0, turn = 0) {
    const i = this.n * 4 - 4, j = this.n * 2 - 2, a = this.a;
    a[i] = phase; a[i + 1] = walk; a[i + 2] = arms; a[i + 3] = nod; this.b[j] = joy; this.b[j + 1] = turn; return this;
  }
  end() {
    this.mesh.count = this.n; this.mesh.visible = this.n > 0;
    if (!this.n) return;
    for (const a of this.attrs) { a.range.count = this.n * a.itemSize; a.updateRanges.length = 0; a.updateRanges.push(a.range); a.needsUpdate = true; }
  }
}

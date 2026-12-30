// Preview Autumn without the live kitchen: timeout 300 .runtime/node scripts/shot-autumn-scenery.mjs [webkit|chromium]
import { mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { launch } from './pw.mjs';
import { serve } from './shot-world.mjs';

const out = fileURLToPath(new URL('../tests/out/', import.meta.url));
const views = {
  chegada: [-1, 8.4], portao: [0, 15.5], horta: [0, -19.4], oeste: [-9.15, -2.5], leste: [9.15, -2.6],
  cozinha: [0, 0.6], 'horta-oeste': [-8.8, -18], 'horta-leste': [8.8, -18],
  encosta: [6.2, -30.5, true], // only the framing changes, to inspect the land beyond the playable camera stops
};
const cfg = {
  world: { minX: -9.5, maxX: 9.5, minZ: -19.4, maxZ: 13 }, gate: { x: 0, z: 15.5 }, spawn: { x: -1, z: 8.4 },
  // Fixed solids and pads from docs/AUTUMN.md. Their boxes never count as scenery.
  stations: {
    oven: { x: -6.6, z: -2.5, solid: { w: 2.4, d: 1.8 }, h: 1.27, color: 0xb45f49 },
    festa: { x: 5.6, z: -2.6, solid: { w: 5.6, d: 1.8 }, h: 0.81, color: 0x658253 },
    forno: { x: -3.2, z: 8.6, solid: { w: 2.4, d: 2.2 }, h: 1.48, color: 0xaa6c47 },
    compost: { x: -8.85, z: 12.35, solid: { w: 1.3, d: 1.3 }, h: 0.56, color: 0x666a59 },
  },
};
const html = `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<link rel="icon" href="data:,"><script type="importmap">{"imports":{"three":"/vendor/three.min.js","three/addons/":"/vendor/addons/"}}</script>
<style>html,body { margin: 0; height: 100%; overflow: hidden } canvas { width: 100%; height: 100%; display: block }</style><canvas></canvas>`;

async function setup(config) {
  const [{ World }, { Autumn, AUTUMN_LIGHT: l }, { makeLook }, { clearKit }, THREE] = await Promise.all([
    import('/world.js'), import('/world/autumn.js'), import('/world/shading.js'), import('/world/kit.js'), import('three'),
  ]);
  const renderer = new THREE.WebGLRenderer({ canvas: document.querySelector('canvas'), antialias: true, powerPreference: 'high-performance' });
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap; renderer.info.autoReset = false;
  const scene = new THREE.Scene(); scene.background = new THREE.Color(l.sky); scene.fog = new THREE.Fog(l.sky, 40, 90);
  scene.add(new THREE.HemisphereLight(l.skyColor, l.grounds, l.skyIntensity));
  const sun = new THREE.DirectionalLight(l.sunColor, l.sunIntensity); sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024); sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.035; scene.add(sun, sun.target);
  const look = makeLook(), land = new THREE.Group(), markers = new THREE.Group(); scene.add(land, markers);
  const world = Object.assign(Object.create(World.prototype), {
    renderer, scene, sun, look, garden: new Autumn(land, look, config), cfg: config, spec: {}, pid: 'a',
    camera: new THREE.PerspectiveCamera(36, 0.5, 4, 120), near: 0, vp: new THREE.Matrix4(),
    at: new THREE.Vector3(), tmp: new THREE.Vector3(), up: new THREE.Vector3(), right: new THREE.Vector3(), sunDir: new THREE.Vector3(),
  });
  clearKit(); world.sunLow(l.low); world.resize(innerWidth, innerHeight, 1);
  const marker = (x, z, w, d, h, color) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshLambertMaterial({ color }));
    mesh.position.set(x, h / 2, z); mesh.castShadow = h > 0.3; mesh.receiveShadow = true; markers.add(mesh);
  };
  for (const { x, z, h, color, solid: { w, d } } of Object.values(config.stations)) marker(x, z, w, d, h, color);
  for (const [x, z, c] of [[0.8, 10, 0x764970], [-6.2, 10, 0x7a6d40], [3.4, 10, 0x6d698a], [6.2, 10, 0x508273], [-3.2, 11, 0x9d5a55]]) marker(x, z, 0.68, 0.68, 0.036, c);
  const view = { players: { a: { x: 0, z: 0 } } };
  look.time.value = 12.4;
  window.drawFarm = (x, z, photo, inspect = false) => {
    view.players.a.x = x; view.players.a.z = z; world.fresh = !inspect;
    if (inspect) world.at.set(x, 0, z);
    world.moveCamera(view, 0);
    markers.visible = false; renderer.info.reset(); renderer.render(scene, world.camera);
    const { calls, triangles } = renderer.info.render;
    if (photo) { markers.visible = true; renderer.render(scene, world.camera); }
    return { calls, triangles };
  };
  window.measureFarm = () => {
    const { minX, maxX, minZ } = config.world, maxZ = config.gate.z;
    const calls = { calls: 0 }, triangles = { triangles: 0 };
    for (let i = 0; i < 7; i++) for (let j = 0; j < 9; j++) {
      const x = minX + i * (maxX - minX) / 6, z = minZ + j * (maxZ - minZ) / 8;
      const stats = { ...window.drawFarm(x, z, false), x, z };
      if (stats.calls > calls.calls || stats.calls === calls.calls && stats.triangles > calls.triangles) Object.assign(calls, stats);
      if (stats.triangles > triangles.triangles) Object.assign(triangles, stats);
    }
    return { calls, triangles };
  };
  window.disposeFarm = () => { world.release(scene); look.plain.dispose(); look.rigged.dispose(); look.riggedDepth.dispose(); sun.shadow.dispose(); renderer.dispose(); };
}

const engine = process.argv[2] ?? 'webkit';
if (engine !== 'webkit' && engine !== 'chromium') throw new Error('Escolha webkit ou chromium.');
await mkdir(out, { recursive: true });
const server = await serve(); let browser;
try {
  browser = await launch(engine);
  for (const [width, height] of [[390, 844], [844, 390]]) {
    const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 });
    const errors = [];
    page.on('pageerror', (error) => errors.push(String(error)));
    page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') errors.push(m.text()); });
    await page.route(`${server.url}/autumn-scenery`, (route) => route.fulfill({ contentType: 'text/html; charset=utf-8', body: html }));
    await page.goto(`${server.url}/autumn-scenery`); await page.evaluate(setup, cfg);
    for (const [name, pos] of Object.entries(views)) {
      const { calls, triangles } = await page.evaluate(([x, z, inspect]) => window.drawFarm(x, z, true, inspect), pos);
      console.log(`${width}×${height} ${name}: ${calls} chamadas, ${triangles} triângulos`);
      await page.screenshot({ path: `${out}autumn-${width}-${name}${engine === 'webkit' ? '' : `-${engine}`}.png` });
      if (calls > 16 || triangles > 26000) process.exitCode = 1;
    }
    const worst = await page.evaluate(() => window.measureFarm());
    const report = ({ x, z, calls, triangles }) => `${calls} chamadas, ${triangles} triângulos (x=${x.toFixed(2)}, z=${z.toFixed(2)})`;
    console.log(`${width}×${height} pior de 63: por chamadas, ${report(worst.calls)}; por triângulos, ${report(worst.triangles)}`);
    if (worst.calls.calls > 16 || worst.triangles.triangles > 26000) process.exitCode = 1;
    if (errors.length) { console.error(errors.join('\n')); process.exitCode = 1; }
    await page.evaluate(() => window.disposeFarm()); await page.close();
  }
} finally {
  try { await browser?.close(); } finally { await server.close(); }
}

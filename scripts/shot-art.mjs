// Renders client/art/capybara.png and client/icon.png from the game's own capybara model.
//   .runtime/node scripts/shot-art.mjs
import { mkdir, stat, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { launch } from './pw.mjs';
import { serve, openWorld } from './shot-world.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));

// Runs in the page. Draws at three times the size and shrinks, for smooth edges.
async function paint({ what, w, h }) {
  const THREE = await import('three'), { Builder, Batch, setFineness, cyl, disc, torus, lathe, blob } = await import('/world/kit.js');
  const { makeLook } = await import('/world/shading.js'), { capybara, COLOR_HEX } = await import('/world/animals.js'), { itemGeometry } = await import('/world/items.js');
  const canvas = document.createElement('canvas'), renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(1); renderer.setSize(w * 3, h * 3, false); renderer.setClearColor(0, 0); renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
  const scene = new THREE.Scene(), look = makeLook(), icon = what === 'icon'; look.time.value = 0.4;
  scene.add(new THREE.HemisphereLight(0xfdf6ee, 0xd8b795, 2.15)); const sun = new THREE.DirectionalLight(0xffe9cb, 2.3); sun.position.set(-3, 5.5, 5); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.02; sun.shadow.radius = 4;
  Object.assign(sun.shadow.camera, { left: -1.6, right: 1.6, top: 1.8, bottom: -1.8, near: 1, far: 14 }); scene.add(sun);
  setFineness(3);
  const place = (geo, x, y, z, ry = 0, rx = 0, rz = 0, s = 1, rig = false) => { const b = new Batch(scene, geo, look, 1, { rig }); b.push(x, y, z, ry, rx, rz, s); return b; };
  const capy = place(capybara(), 0, icon ? 0 : -0.17, 0, icon ? -0.14 : -0.16, 0, 0, 1, true); capy.color(new THREE.Color(COLOR_HEX.caramel)); capy.anim(0, 0, 0, icon ? 0.06 : 0.02, icon ? 0 : 1, 0); capy.end();
  if (!icon) {
    // a cedar tub, filled to the brim, with two oranges for company
    const b = new Builder(), R = 0.74, H = 0.56, n = 20;
    for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2; b.group([Math.sin(a) * R, H / 2, Math.cos(a) * R], [0, a, 0], 1, (g) => g.add(blob(0.124, H / 2 + 0.012, 0.055, { n: 7, w: 10, h: 6 }), [0xd99a5f, 0xcb8a50, 0xe2a76c][(i * 2) % 3])); }
    for (const y of [0.13, 0.41]) b.add(torus(R + 0.045, 0.028, 24, 4), 0xe9bd55, { p: [0, y, 0], r: [Math.PI / 2, 0, 0], s: [1, 1, 1.5] });
    b.add(disc(R - 0.03, 60), 0x74cfd0, { p: [0, 0.485, 0], r: [-Math.PI / 2, 0, 0] });
    for (const [r, x, z] of [[0.47, 0, 0.02], [0.58, 0, 0.02], [0.16, -0.46, 0.36], [0.16, 0.52, 0.22]]) b.add(torus(r, 0.008, 20, 2), 0xe2fbf6, { p: [x, 0.488, z], r: [Math.PI / 2, 0, 0], s: [1, 1, 0.5] });
    b.add(disc(R, 40), 0x8a5a3c, { p: [0, 0.01, 0], r: [Math.PI / 2, 0, 0] }); place(b.build({ ao: 0.22, y0: 0, y1: 0.35 }), 0, 0, 0).end();
    place(itemGeometry('orange'), -0.46, 0.39, 0.36, 0.7, 0.2, 0.1, 0.72).end(); place(itemGeometry('orange'), 0.52, 0.39, 0.22, 2.6, -0.1, -0.25, 0.72).end();
  }
  const cam = new THREE.PerspectiveCamera(icon ? 20 : 22, w / h, 0.1, 40);
  if (icon) { cam.position.set(0, 1.6, 3.5); cam.lookAt(0, 1.225, 0.1); } else { cam.position.set(0, 1.95, 4.75); cam.lookAt(0, 0.645, 0); }
  renderer.render(scene, cam);
  const out = document.createElement('canvas'); out.width = w; out.height = h; const g = out.getContext('2d'); g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
  if (icon) {
    const q = g.createRadialGradient(w / 2, h * 0.42, 8, w / 2, h * 0.5, w * 0.78); q.addColorStop(0, '#fff3cf'); q.addColorStop(0.55, '#ffd58a'); q.addColorStop(1, '#f7a94f'); g.fillStyle = q; g.fillRect(0, 0, w, h);
    g.fillStyle = 'rgba(255,255,255,.28)'; for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2 + 0.1; g.beginPath(); g.moveTo(w / 2, h * 0.5); g.arc(w / 2, h * 0.5, w, a, a + 0.24); g.fill(); }
  }
  g.drawImage(canvas, 0, 0, w, h); setFineness(1);
  // what is drawn must fit: report the bounds of everything opaque
  const d = g.getImageData(0, 0, w, h).data; let x0 = w, x1 = 0, y0 = h, y1 = 0; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (d[(y * w + x) * 4 + 3] > 8) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  return { url: out.toDataURL('image/png'), bounds: [x0, y0, x1, y1] };
}

const site = await serve(), browser = await launch('webkit');
try {
  const { page, errors } = await openWorld(browser, site.url, 'view=early&run=0', { scale: 1 }); await mkdir(root + 'client/art', { recursive: true });
  for (const [file, job] of [['client/art/capybara.png', { what: 'capybara', w: 600, h: 640 }], ['client/icon.png', { what: 'icon', w: 180, h: 180 }]]) {
    const { url, bounds } = await page.evaluate(paint, job); await writeFile(root + file, Buffer.from(url.split(',')[1], 'base64')); console.log(file, job.w + 'x' + job.h, (await stat(root + file)).size, 'bytes, drawn within', bounds.join(' '));
  }
  if (errors.length) { console.error(errors); process.exitCode = 1; }
} finally { await browser.close(); await site.close(); }

// Renders client/art/capybara.webp, client/icon.png and the wardrobe's pictures (client/art/clothes/) from the game's own models.
//   .runtime/node scripts/shot-art.mjs      (needs ffmpeg with WebP)
import { spawnSync } from 'node:child_process';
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

// The wardrobe's pictures, all from one page: hats and shirts on a capybara, shoes by themselves.
async function paintClothes({ size }) {
  const THREE = await import('three'), { Batch, setFineness } = await import('/world/kit.js'), { makeLook } = await import('/world/shading.js');
  const { capybara, COLOR_HEX } = await import('/world/animals.js'), { clothesGeometry, DUCKS } = await import('/world/clothes.js'), { CLOTHES } = await import('/shared/wardrobe.js');
  const canvas = document.createElement('canvas'), renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true }), pictures = {};
  renderer.setPixelRatio(1); renderer.setSize(size * 2, size * 2, false); renderer.setClearColor(0, 0); setFineness(2);
  for (const id in CLOTHES) {
    const { slot } = CLOTHES[id], scene = new THREE.Scene(), look = makeLook(), sun = new THREE.DirectionalLight(0xffe9cb, 2.4); look.time.value = 0.4;
    scene.add(new THREE.HemisphereLight(0xfdf6ee, 0xd8b795, 2.15), sun); sun.position.set(-3, 5.5, 5);
    const put = (geo, y = 0, s = 1) => { const b = new Batch(scene, geo, look, 1, { rig: true }); b.push(0, y, 0, slot === 'shoes' ? 0.5 : 0.35, 0, 0, s); b.anim(0, 0, 0, 0.02); return b; };
    if (slot !== 'shoes') { const c = put(capybara({ bare: true })); c.color(new THREE.Color(COLOR_HEX.caramel)); c.end(); }
    if (id === 'ducks') for (let i = 0; i < DUCKS.n; i++) put(clothesGeometry(id), DUCKS.y + i * DUCKS.step, 1 - i * 0.1).end(); else put(clothesGeometry(id)).end();
    const [y, wide, up] = { hat: [id === 'ducks' ? 1.6 : id === 'pineapple' ? 1.5 : 1.33, id === 'ducks' || id === 'pineapple' ? 1.5 : 1.32, 0.42], shirt: [0.56, 1.42, 0.35], shoes: [0.17, 0.95, 0.85] }[slot], cam = new THREE.PerspectiveCamera(20, 1, 0.1, 40), far = wide / 2 / Math.tan(Math.PI / 18);
    cam.position.set(0, y + Math.sin(up) * far, Math.cos(up) * far); cam.lookAt(0, y, 0); renderer.render(scene, cam);
    const out = document.createElement('canvas'); out.width = out.height = size; const g = out.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(canvas, 0, 0, size, size); pictures[id] = out.toDataURL('image/png');
  }
  setFineness(1); return pictures;
}

const site = await serve(), browser = await launch('webkit');
try {
  const { page, errors } = await openWorld(browser, site.url, 'view=early&run=0', { scale: 1 }); await mkdir(root + 'client/art', { recursive: true });
  for (const [file, job] of [['client/art/capybara.webp', { what: 'capybara', w: 450, h: 480 }], ['client/icon.png', { what: 'icon', w: 180, h: 180 }]]) {
    const { url, bounds } = await page.evaluate(paint, job); let data = Buffer.from(url.split(',')[1], 'base64'); if (file.endsWith('.webp')) { const result = spawnSync('ffmpeg', ['-loglevel', 'error', '-i', 'pipe:0', '-c:v', 'libwebp', '-quality', '85', '-f', 'webp', 'pipe:1'], { input: data }); if (result.status !== 0) throw new Error(String(result.stderr)); data = result.stdout; } await writeFile(root + file, data); console.log(file, job.w + 'x' + job.h, (await stat(root + file)).size, 'bytes, drawn within', bounds.join(' '));
  }
  const pictures = await page.evaluate(paintClothes, { size: 168 }); await mkdir(root + 'client/art/clothes', { recursive: true });
  for (const id in pictures) await writeFile(`${root}client/art/clothes/${id}.png`, Buffer.from(pictures[id].split(',')[1], 'base64'));
  // all of them on one sheet, to look at
  const sheet = await page.evaluate(async (all) => { const c = document.createElement('canvas'); c.width = 6 * 220; c.height = Math.ceil(Object.keys(all).length / 6) * 220; const g = c.getContext('2d'); g.fillStyle = '#fff9ed'; g.fillRect(0, 0, c.width, c.height); let i = 0; for (const id in all) { const m = new Image(); m.src = all[id]; await m.decode(); g.drawImage(m, (i % 6) * 220 + 10, Math.floor(i / 6) * 220 + 10, 200, 200); i++; } return c.toDataURL('image/png'); }, pictures);
  await mkdir(root + 'tests/out', { recursive: true }); await writeFile(root + 'tests/out/clothes.png', Buffer.from(sheet.split(',')[1], 'base64'));
  if (errors.length) { console.error(errors); process.exitCode = 1; }
} finally { await browser.close(); await site.close(); }

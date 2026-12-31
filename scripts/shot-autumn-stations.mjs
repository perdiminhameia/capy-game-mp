// .runtime/node scripts/shot-autumn-stations.mjs [webkit|chromium]
// Reviews the real meshes with World shaders, at the portrait game scale and closer for inspection.
import { mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { launch } from './pw.mjs';
import { serve } from './shot-world.mjs';

const out = fileURLToPath(new URL('../tests/out/', import.meta.url));
const engine = process.argv[2] || 'webkit';
const site = await serve();
let browser;
try {
  browser = await launch(engine);
  const page = await browser.newPage({ viewport: { width: 820, height: 1100 }, deviceScaleFactor: 1 });
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  const url = `${site.url}/autumn-stations-art.html`;
  await page.route(url, (route) => route.fulfill({ contentType: 'text/html; charset=utf-8', body: `<!doctype html>
    <html lang="pt-BR"><meta charset="utf-8"><title>Estações do outono</title><link rel="icon" href="data:,">
    <script type="importmap">{"imports":{"three":"/vendor/three.min.js","three/addons/":"/vendor/addons/"}}</script>
    <style>
      body { margin: 8px; background: #fff4e4; color: #5a3d30; font: 600 13px system-ui; }
      section { width: max-content; } article { display: flex; border-top: 1px solid #dfc6a5; }
      header { display: grid; grid-template-columns: 200px 200px 280px; text-align: center; padding: 5px 0; }
      canvas { display: block; } figure { margin: 0; } figcaption { padding: 4px 8px; }
      #etapas { display: grid; grid-template-columns: repeat(5, 132px); gap: 4px; }
    </style><body></body></html>` }));
  await page.goto(url);
  await page.evaluate(paint);
  await mkdir(out, { recursive: true });
  for (const [id, suffix] of [['estacoes', ''], ['etapas', '-forno'], ['festa', '-festa'], ['pizza', '-pizza'], ['luzes', '-luzes'], ['rosto', '-rosto']]) {
    const file = `${out}autumn-stations${suffix}${engine === 'webkit' ? '' : '-' + engine}.png`;
    await page.locator(`#${id}`).screenshot({ path: file, timeout: 30000 });
    console.log(file);
  }
  if (errors.length) throw new Error(errors.join('\n'));
} finally { await browser?.close(); await site.close(); }

async function paint() {
  const THREE = await import('three');
  const { Batch, Builder, blob, cyl, clearKit } = await import('/world/kit.js');
  const { makeLook, waterMaterial } = await import('/world/shading.js');
  const { guest, capybara } = await import('/world/animals.js');
  const { AUTUMN_CREATURES } = await import('/world/autumn-creatures.js');
  const { AUTUMN_GOODS } = await import('/world/autumn-goods.js');
  const { Autumn, AUTUMN_LIGHT } = await import('/world/autumn.js');
  const { AUTUMN } = await import('/shared/autumn.js');
  const { AUTUMN_MODELS, AUTUMN_SLOTS, TUB_SEATS, TABLE_SEATS, TABLE_SEAT_Y, TABLE_PIZZA, WATER_Y, tubGeometry, forno,
    FEAST_SEATS, FEAST_SEAT_Y, FEAST_PIZZA, CART_TOP, CART_WHEELS, giantPizza, lanternStrings } = await import('/world/autumn-stations.js');
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  renderer.setClearColor(0, 0); renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
  const scene = new THREE.Scene(), look = makeLook();
  const sun = new THREE.DirectionalLight(AUTUMN_LIGHT.sunColor, AUTUMN_LIGHT.sunIntensity);
  sun.position.set(-0.42, 0.82, 0.4).normalize().lerp(new THREE.Vector3(-0.8, 0.43, 0.32).normalize(), AUTUMN_LIGHT.low)
    .normalize().multiplyScalar(32); sun.castShadow = true;
  Object.assign(sun.shadow.camera, { left: -8, right: 8, top: 16, bottom: -16, near: 1, far: 70 });
  sun.shadow.mapSize.set(1024, 1024); sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.035; sun.shadow.radius = 2.2 + 2.6 * AUTUMN_LIGHT.low;
  scene.add(new THREE.HemisphereLight(AUTUMN_LIGHT.skyColor, AUTUMN_LIGHT.grounds, AUTUMN_LIGHT.skyIntensity), sun);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(100, 100), new THREE.ShadowMaterial({ opacity: 0.19, color: 0x745533 }));
  ground.rotation.x = -Math.PI / 2; ground.position.y = -0.009; ground.receiveShadow = true; scene.add(ground);
  const PITCH = 52 * Math.PI / 180, FOV = 36, DIST = (9.6 * 844 / 390) / 2 / Math.tan(FOV * Math.PI / 360);
  const camera = new THREE.PerspectiveCamera(FOV, 390 / 844, DIST * 0.3, DIST + 70);
  const water = new THREE.InstancedMesh(tubGeometry(), waterMaterial(look.time), 1);
  const waterPose = new THREE.Matrix4(); water.visible = false; scene.add(water);
  const visitors = ['fox', 'panda', 'rabbit'].map((id) => new Batch(scene, guest(id), look, 1, { rig: true }));
  // Use simple stand-ins to test the clearance with goods of the intended size.
  const grapes = new Builder();
  for (const [x, y, z] of [[0, 0.06, 0.02], [-0.058, 0.145, 0.028], [0.072, 0.143, 0.03], [0, 0.23, 0.06], [-0.09, 0.237, -0.033], [0.09, 0.235, -0.038]])
    grapes.add(blob(0.083, 0.085, 0.083, { w: 6, h: 4 }), y > 0.2 ? 0x623f80 : 0x543273, { p: [x, y, z] });
  const cone = new Builder();
  cone.add(blob(0.168, 0.155, 0.168, { w: 7, h: 5 }), 0x955b46, { p: [0, 0.152, 0] });
  const pizza = new Builder();
  pizza.add(cyl(0.31, 0.29, 0.046, 14), 0xd58c4b, { p: [0, 0.023, 0] });
  pizza.add(cyl(0.277, 0.28, 0.021, 14), 0xffc870, { p: [0, 0.055, 0] });
  for (const [x, z] of [[0, 0.16], [-0.15, 0.02], [0.12, -0.065], [-0.07, -0.13], [0.19, 0.09]])
    pizza.add(cyl(0.043, 0.043, 0.012, 6), 0xbe4f35, { p: [x, 0.07, z] });
  const props = { vine: new Batch(scene, grapes.build(), look, 5, { cast: false }),
    araucaria: new Batch(scene, cone.build(), look, 5, { cast: false }), table: new Batch(scene, pizza.build(), look, 1, { cast: false }) };
  props.bananaTree = new Batch(scene, AUTUMN_GOODS.banana(), look, 6, { cast: false });
  look.time.value = 1.1;

  const section = (id) => { const s = document.createElement('section'); s.id = id; document.body.append(s); return s; };
  const cell = (row, width, height, zoom, yaw = 0, label = '', rise = 0, target = [0, zoom === 1 ? 0.5 : 1.05, 0]) => {
    camera.far = DIST / zoom + 70;
    camera.setViewOffset(390, 844, (390 - width) / 2, (844 - height) / 2 - rise, width, height);
    const d = DIST / zoom, [x, y, z] = target;
    camera.position.set(x, y + Math.sin(PITCH) * d, z + Math.cos(PITCH) * d); camera.lookAt(...target);
    scene.rotation.y = yaw;
    // The water shader reads its instance transform directly, not the parent scene's turn.
    if (water.visible) {
      water.setMatrixAt(0, waterPose.makeRotationY(yaw).setPosition(0, WATER_Y, 0)); water.instanceMatrix.needsUpdate = true;
    }
    renderer.setSize(width * 2, height * 2); renderer.render(scene, camera);
    const canvas = document.createElement('canvas'); canvas.width = width; canvas.height = height;
    const g = canvas.getContext('2d'); g.fillStyle = '#e3c7a0'; g.fillRect(0, 0, width, height); g.imageSmoothingQuality = 'high';
    g.drawImage(renderer.domElement, 0, 0, width, height);
    if (!label) { row.append(canvas); return; }
    const frame = document.createElement('figure'), title = document.createElement('figcaption');
    title.textContent = label; frame.style.width = `${width}px`; frame.append(canvas, title); row.append(frame);
  };
  const place = (geometry, rig, p = [0, 0, 0], scale = 1, cast = true, angle = 0, color) => {
    const b = new Batch(scene, geometry, look, 1, { rig, cast });
    b.begin(); b.push(...p, angle, 0, 0, scale);
    if (color) b.color(new THREE.Color(color));
    b.end();
    return () => { scene.remove(b.mesh); b.mesh.dispose(); geometry.dispose(); };
  };
  const fill = (id, show) => {
    if (props[id]) {
      const b = props[id]; b.begin();
      if (show) for (const [x, y, z] of AUTUMN_SLOTS[id] || [TABLE_PIZZA]) b.push(x, y, z);
      b.end();
    }
    const seats = id === 'tub' ? TUB_SEATS : id === 'table' ? TABLE_SEATS : [];
    visitors.forEach((b, i) => {
      b.begin();
      if (show && seats[i]) {
        const [x, z] = seats[i], table = id === 'table';
        b.push(x, table ? TABLE_SEAT_Y : WATER_Y - 0.43, z, 0, table ? -0.22 : 0);
        b.anim(0, table ? -1 : 0, table ? 0.12 : 0, table ? 0.12 : -0.36);
      }
      b.end();
    });
  };
  const stations = section('estacoes'), header = document.createElement('header'); stations.append(header);
  for (const label of ['Jogo · 52°', 'Em uso · 52°', 'De perto · 52°']) { const p = document.createElement('span'); p.textContent = label; header.append(p); }
  for (const [id, label] of [['vine', 'Parreira'], ['araucaria', 'Araucária'], ['tub', 'Banho de barril'], ['table', 'Mesa da fazenda'], ['bananaTree', 'Bananeira'], ['forno', 'Forno de capivara']]) {
    const row = document.createElement('article'); stations.append(row);
    const [make, rig] = AUTUMN_MODELS[id], remove = place(make(), rig); water.visible = id === 'tub';
    const pine = id === 'araucaria', banana = id === 'bananaTree';
    cell(row, 200, 192, 1, 0, label, pine ? 62 : banana ? 22 : 0);
    fill(id, true); cell(row, 200, 192, 1, 0, '', pine ? 62 : banana ? 22 : 0);
    cell(row, 280, 192, pine ? 1.17 : 1.45, -0.25, '', pine ? 58 : banana ? 20 : 0);
    fill(id, false); remove();
  }
  const stages = section('etapas');
  for (let stage = 0; stage <= 22; stage++) {
    const remove = place(forno(0, stage, stage < 2), true);
    cell(stages, 132, 116, 1, 0, stage === 22 ? 'Pronto!' : `Etapa ${stage}`, 12); remove();
  }
  // The last pair uses two draws: the standing body and the newest piece in flight.
  const standing = place(forno(0, 21), true), flying = new Batch(scene, forno(21, 22), look, 1, { rig: true });
  flying.begin(); flying.push(0, 0.16, 0); flying.end();
  cell(stages, 132, 116, 1, 0, 'Última peça', 12); standing();
  scene.remove(flying.mesh);

  const full = ['Marguerita', 'Mucarela', 'Calabresa', 'Banana'];
  const states = [[Array(4).fill(null), false, 'Só a massa'], [[full[0], null, null, full[3]], false, 'Dois sabores'], [full, true, 'Assada']];
  const article = (s) => { const r = document.createElement('article'); s.append(r); return r; };
  const feast = section('festa'), feastTable = place(AUTUMN_MODELS.longTable[0](), true);
  cell(article(feast), 390, 220, 1, 0, 'Mesa da festa', 18);
  for (const [i, id] of ['sheep', 'owl', 'deer', 'squirrel', 'porcupine', 'guineafowl'].entries()) {
    const b = new Batch(scene, AUTUMN_CREATURES[id](), look, 1, { rig: true });
    const [x, z] = FEAST_SEATS[i];
    b.begin(); b.push(x, FEAST_SEAT_Y, z, 0, -0.22); b.anim(i, -1, 0.12, 0.12); b.end();
    visitors.push(b);
  }
  for (const [quarters, baked, label] of states) {
    const remove = place(giantPizza(quarters, baked), false, FEAST_PIZZA, 0.62, false);
    const row = article(feast);
    cell(row, 322, 205, 1, 0, label, 18);
    cell(row, 370, 238, 1.34, -0.16, 'De perto', 24);
    remove();
  }
  feastTable(); visitors.forEach((b) => scene.remove(b.mesh));

  const pizzas = section('pizza');
  for (const [quarters, baked, label] of [...states, [full, false, 'Quatro sabores, antes de assar']]) {
    const remove = place(giantPizza(quarters, baked), false), r = article(pizzas);
    cell(r, 145, 122, 1, 0, label);
    cell(r, 310, 236, 2.85, 0, 'De perto', 0, [0, 0.15, 0]);
    remove();
  }
  const cart = place(AUTUMN_MODELS.cart[0](), true);
  const wheels = CART_WHEELS.map((p) => place(AUTUMN_MODELS.cartWheel[0](), false, p));
  for (const withPie of [false, true]) {
    const r = article(pizzas), remove = withPie ? place(giantPizza(full, true), false, CART_TOP, 0.81, false) : () => {};
    cell(r, 145, 122, 1, 0, withPie ? 'Carrinho com pizza' : 'Carrinho');
    cell(r, 280, 200, 2.32, 0.92, 'De perto', 0, [0, 0.39, 0]);
    remove();
  }
  cart(); wheels.forEach((remove) => remove());

  const faces = section('rosto'), face = article(faces);
  const oven = place(forno(), true, [-1.07, 0, 0]);
  const capy = place(capybara(), true, [0.7, 0, 0.15], 1, true, 0, 0xd2904e);
  cell(face, 208, 180, 1, 0, 'O forno e a capivara');
  cell(face, 390, 252, 2.10, -0.25, 'De perto', 6, [-0.28, 1.0, 0]);
  cell(article(faces), 390, 241, 2.2, 0.48, 'O focinho e a boca do forno', 0, [-0.4, 0.88, 0]);
  oven(); capy();

  const lights = section('luzes');
  new Autumn(scene, look, AUTUMN);
  const wire = place(lanternStrings(), false, [0, 0, 0], 1, false);
  cell(article(lights), 370, 460, 0.30, 0, 'Varal de luzinhas · sítio', 16, [0, 1.4, -3.6]);
  cell(article(lights), 390, 260, 1, 0, 'Trecho no jogo', 28, [6, 1.9, -8]);
  cell(article(lights), 390, 196, 2.80, 0, 'De perto', 0, [5.0, 3.71, -8]);
  wire(); clearKit(); renderer.dispose();
}

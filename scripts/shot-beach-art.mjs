// .runtime/node scripts/shot-beach-art.mjs [webkit|chromium]
// Renders the actual meshes, shader, lighting and camera scale to review the beach art without a save.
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
  const page = await browser.newPage({ viewport: { width: 990, height: 780 }, deviceScaleFactor: 1 });
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  // Use the same static server and import map as the game, but don't start World or a room.
  const url = `${site.url}/beach-art.html`;
  await page.route(url, (route) => route.fulfill({ contentType: 'text/html; charset=utf-8', body: `<!doctype html>
    <html lang="pt-BR"><meta charset="utf-8"><title>Modelos da praia</title><link rel="icon" href="data:,">
    <script type="importmap">{"imports":{"three":"/vendor/three.min.js","three/addons/":"/vendor/addons/"}}</script>
    <style>
      body { margin: 10px; background: #fff6e6; color: #583e31; font: 600 14px system-ui; }
      section { width: max-content; } header, article { display: grid; grid-template-columns: 108px repeat(5, 170px); align-items: center; }
      header { padding-block: 5px; text-align: center; } article { border-top: 1px solid #e5d0b4; }
      article span { padding: 8px; } canvas { display: block; } #tamarin-icon { padding: 10px; }
      #pictures { display: grid; grid-template-columns: repeat(5, 196px); gap: 6px; }
      figure { display: grid; grid-template-columns: 112px 40px 25px; gap: 6px; align-items: end; margin: 0; }
      figcaption { grid-column: 1 / -1; }
    </style><body></body></html>` }));
  await page.goto(url);
  await page.evaluate(paint);
  await mkdir(out, { recursive: true });
  for (const id of ['guests', 'helpers', 'goods', 'pictures', 'tamarin-icon']) {
    const file = `${out}beach-${id}${engine === 'webkit' ? '' : '-' + engine}.png`;
    await page.locator(`#${id}`).screenshot({ path: file, timeout: 30000 });
    console.log(file);
  }
  if (errors.length) throw new Error(errors.join('\n'));
} finally { await browser?.close(); await site.close(); }

async function paint() {
  const THREE = await import('three');
  const { Batch, clearKit } = await import('/world/kit.js'), { makeLook } = await import('/world/shading.js');
  const { capybara, guest, helper, towel, tray, COLOR_HEX } = await import('/world/animals.js');
  const { itemGeometry } = await import('/world/items.js');
  const { BEACH_CREATURES, BEACH_TOP } = await import('/world/beach-creatures.js');
  const { BEACH_GOODS } = await import('/world/beach-goods.js');
  const { BEACH_PAINT } = await import('/world/beach-paint.js');

  const W = 170, HEIGHT = 154, PITCH = 52 * Math.PI / 180, FOV = 36, SCALE = 2;
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  renderer.setSize(W * SCALE, HEIGHT * SCALE); renderer.setClearColor(0, 0); renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  const scene = new THREE.Scene(), look = makeLook();
  const sun = new THREE.DirectionalLight(0xffe9cb, 2.45);
  sun.position.set(-0.42, 0.82, 0.4).normalize().multiplyScalar(5); sun.castShadow = true;
  Object.assign(sun.shadow.camera, { left: -2, right: 2, top: 2, bottom: -2, near: 1, far: 12 });
  sun.shadow.mapSize.set(1024, 1024); sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.02; sun.shadow.radius = 2.2;
  scene.add(new THREE.HemisphereLight(0xfdf6ee, 0xa3ae8c, 2.05), sun);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(100, 100), new THREE.ShadowMaterial({ opacity: 0.17, color: 0x745533 }));
  ground.rotation.x = -Math.PI / 2; ground.position.y = -0.004; ground.receiveShadow = true; scene.add(ground);
  const camera = new THREE.PerspectiveCamera(FOV, W / HEIGHT, 0.1, 120);
  const support = [new Batch(scene, towel(), look, 1, { cast: false }), new Batch(scene, tray(), look, 1)];
  const blue = new THREE.Color(0x69b7e2), caramel = new THREE.Color(COLOR_HEX.caramel);
  const setCamera = (pitch, y, tall, game) => {
    camera.clearViewOffset(); camera.aspect = W / HEIGHT;
    if (game) camera.setViewOffset(390, 844, (390 - W) / 2, (844 - HEIGHT) / 2, W, HEIGHT);
    const dist = tall / 2 / Math.tan(FOV * Math.PI / 360);
    camera.position.set(0, y + Math.sin(pitch) * dist, Math.cos(pitch) * dist);
    camera.lookAt(0, y, 0); camera.updateProjectionMatrix();
  };
  const cell = (row) => {
    const canvas = document.createElement('canvas'); canvas.width = W; canvas.height = HEIGHT;
    const g = canvas.getContext('2d'); g.fillStyle = row.dataset.ground || '#f8e6cb'; g.fillRect(0, 0, W, HEIGHT); g.imageSmoothingQuality = 'high';
    g.drawImage(renderer.domElement, 0, 0, W, HEIGHT); row.append(canvas);
  };
  const put = (section, name, geometry, { id, top, rig = true, carrying = false, pushing = false, ground: under = '' } = {}) => {
    const row = document.createElement('article'), label = document.createElement('span'); label.textContent = name; row.dataset.ground = under; row.append(label); section.append(row);
    const model = new Batch(scene, geometry, look, 6, { rig });
    for (let col = 0; col < 5; col++) {
      const game = col === 2 || col === 3, moving = col === 3, accessory = col === 4 && top && !pushing;
      const stacked = !rig && col >= 3, pitch = col >= 2 ? PITCH : col ? 0.38 : 0.05;
      let y = moving && id === 'macaw' ? 0.44 : moving && rig ? 0.064 : 0;
      if (accessory && !carrying) y = -0.025; // expose the head/towel contact instead of hiding it behind pool water
      const heading = [0, -0.68, 0, -0.54, -0.54][col], yCenter = rig ? 0.72 : stacked ? 0.45 : 0.24;
      setCamera(pitch, yCenter, game ? Math.max(9.6 / (390 / 844), 12.5) : rig ? 2.04 : (stacked ? 1.20 : 0.84), game);
      const phase = moving ? 1.3 : 0;
      model.begin();
      model.push(0, y, 0, heading, moving && rig ? 0.05 : 0, moving && rig ? 0.085 : 0);
      if (id === 'capy') model.color(caramel);
      if (rig) model.anim(phase, moving ? 1 : 0, (accessory && carrying && id !== 'macaw') || (pushing && col === 4) ? 1 : 0, accessory && !carrying ? -0.36 : -0.06, accessory && !carrying ? 1 : 0);
      if (stacked) for (let level = 1; level < 3; level++) model.push(level * 0.017, level * 0.3, -level * 0.015, heading);
      model.end();
      for (const b of support) b.begin();
      if (accessory) {
        if (carrying) support[1].push(0, y + top + 0.03, 0, heading);
        else support[0].push(-0.29 * Math.sin(heading), y + top - 0.02, -0.29 * Math.cos(heading), heading, -0.3, 0, 0.95).color(blue);
      }
      for (const b of support) b.end();
      look.time.value = 0.34; renderer.render(scene, camera); cell(row);
    }
    scene.remove(model.mesh); model.mesh.dispose(); geometry.dispose();
  };
  const section = (id, names) => {
    const s = document.createElement('section'), header = document.createElement('header'); s.id = id;
    for (const name of names) { const span = document.createElement('span'); span.textContent = name; header.append(span); }
    s.append(header); document.body.append(s); return s;
  };
  const HEADINGS = ['', 'Frente', 'Três quartos', 'Jogo · 52°', 'Em movimento · 52°'];
  const guests = section('guests', [...HEADINGS, 'Com toalha · 52°']);
  for (const [id, name] of [['sloth', 'Preguiça'], ['anteater', 'Tamanduá'], ['wolf', 'Lobo-guará'], ['toucan', 'Tucano'], ['coati', 'Quati'], ['turtle', 'Tartaruga-marinha']])
    put(guests, name, BEACH_CREATURES[id](), { id, top: BEACH_TOP[id] });
  put(guests, 'Raposa · Spring', guest('fox'), { top: 1.34 });
  const helpers = section('helpers', [...HEADINGS, 'Com bandeja · 52°']);
  for (const [id, name] of [['macaw', 'Arara-azul'], ['tamarin', 'Mico-leão-dourado'], ['dog', 'Vira-lata caramelo'], ['vendor', 'Tatu biscoiteiro']])
    put(helpers, name, BEACH_CREATURES[id](), { id, top: id === 'vendor' ? undefined : BEACH_TOP[id], carrying: true });
  // the strong helper carries nothing: the last column shows the arms it pushes the parasol with, the second row dark ground
  put(helpers, 'Onça-preta · empurrando', BEACH_CREATURES.jaguar(), { id: 'jaguar', top: BEACH_TOP.jaguar, pushing: true });
  put(helpers, 'Onça no escuro', BEACH_CREATURES.jaguar(), { id: 'jaguar', top: BEACH_TOP.jaguar, pushing: true, ground: '#3f6268' });
  put(helpers, 'Lontra · Spring', helper('otter'), { top: 1.42, carrying: true });
  put(helpers, 'Capivara · Spring', capybara(), { id: 'capy', top: 1.62, carrying: true });
  const goods = section('goods', ['', 'Frente', 'Três quartos', 'Jogo · 52°', 'Pilha no jogo · 52°', 'Pilha de perto · 52°']);
  for (const [id, name] of [['coco', 'Coco'], ['aguaCoco', 'Água de coco'], ['biscoito', 'Biscoito'], ['picole', 'Picolé'], ['tigela', 'Tigela de açaí'], ['acai', 'Açaí'],
    ['queijo', 'Queijo'], ['espetinho', 'Espetinho'], ['queijoCoalho', 'Queijo coalho'], ['camaraoCru', 'Camarão fresco'], ['empanado', 'Empanado'], ['camarao', 'Camarão']])
    put(goods, name, BEACH_GOODS[id](), { rig: false });
  put(goods, 'Suco · Spring', itemGeometry('juice'), { rig: false });
  put(goods, 'Laranja · Spring', itemGeometry('orange'), { rig: false });
  clearKit(); renderer.dispose();

  // Every picture of the beach as the atlas paints it (sprites.js): large, and at the 25 px it may get on a phone.
  const { Atlas } = await import('/world/sprites.js');
  const atlas = new Atlas({}, true), sheet = document.createElement('section'); sheet.id = 'pictures';
  const picture = (id, size) => {
    const r = atlas.at[id], c = document.createElement('canvas'); c.width = c.height = size;
    const g = c.getContext('2d'); g.fillStyle = size < 112 ? '#fffdf6' : '#f8e6cb'; g.fillRect(0, 0, size, size); g.imageSmoothingQuality = 'high';
    g.drawImage(atlas.texture.image, r.x, r.y, r.w, r.h, 0, 0, size, size); return c;
  };
  for (const id in BEACH_PAINT) {
    const figure = document.createElement('figure'), name = document.createElement('figcaption'); name.textContent = id;
    figure.append(picture(id, 112), picture(id, 40), picture(id, 25), name); sheet.append(figure);
  }
  document.body.append(sheet);
  const icon = document.createElement('section'); icon.id = 'tamarin-icon';
  icon.append(picture('tamarin', 128), picture('tamarin', 40)); document.body.append(icon);
}

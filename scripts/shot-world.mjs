// Screenshots of client/demo.html into tests/out/, and the static server the World tests use.
//   .runtime/node scripts/shot-world.mjs [webkit|chromium] [name…]   take (some of) the shots
//   .runtime/node scripts/shot-world.mjs --serve [port]              gallery for real devices on the network
import { createServer } from 'node:http';
import { readFile, mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { extname, normalize } from 'node:path';
import { launch, devices } from './pw.mjs';

const root = fileURLToPath(new URL('..', import.meta.url)), out = root + 'tests/out/';
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css' };
export async function serve(port = 0, host = '127.0.0.1') {
  const server = createServer(async (req, res) => {
    const p = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/^(\.\.[/\\])+/, '');
    const file = root + (p.startsWith('/shared/') || p === '/tests/fixtures.js' ? p.slice(1) : 'client' + (p === '/' ? '/demo.html' : p));
    try { const body = await readFile(file); res.writeHead(200, { 'content-type': MIME[extname(file)] || 'application/octet-stream', 'cache-control': 'no-store' }); res.end(body); } catch { res.writeHead(404); res.end(); }
  });
  await new Promise((ok, no) => server.on('error', no).listen(port, host, ok));
  return { url: `http://${host}:${server.address().port}`, close: () => new Promise((ok) => { server.closeAllConnections(); server.close(ok); }) };
}
// Opens the gallery without its buttons; `errors` collects everything the page complains about.
export async function openWorld(browser, base, query = '', { desktop = false, scale } = {}) {
  const { defaultBrowserType, ...phone } = devices['iPhone 13'];
  const page = await browser.newPage(desktop ? { viewport: { width: 1280, height: 720 } } : { ...phone, viewport: { width: 390, height: 844 }, ...(scale ? { deviceScaleFactor: scale } : {}) }), errors = [];
  page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') errors.push(m.text()); }); page.on('pageerror', (e) => errors.push(String(e)));
  page.on('request', (r) => { if (!r.url().startsWith(base) && !r.url().startsWith('data:') && !r.url().startsWith('blob:')) errors.push('external request ' + r.url()); });
  await page.goto(`${base}/demo.html?bare=1&${query}`); await page.waitForFunction(() => window.ready, null, { timeout: 60000 });
  return { page, errors };
}

const SHOTS = {
  ...Object.fromEntries([...Array.from({ length: 16 }, (_, i) => String(i)), 'done'].map((id) => ['castle-' + id, ['view=castle-' + id + '&run=0&x=-1&z=10']])),
  'castle-animation': ['view=castle-8&run=0&x=-1&z=10', { piece: 9 }],
  clothes: ['view=clothes&run=0&x=0&z=-1.6'], dressed: ['view=dressed&run=0'], 'dressed-walking': ['view=dressed', { steps: 90 }],
  kinds: ['view=kinds&run=0&x=0&z=8.3'], early: ['view=early&run=0'], 'early-pads': ['view=early&run=0&x=-3.6&z=-11'], middle: ['view=middle&run=0&x=-1&z=-3.6'], 'middle-south': ['view=middle&run=0&x=1&z=6'],
  late: ['view=late&run=0'], 'late-west': ['view=late&run=0&x=-7.2&z=2'], 'late-east': ['view=late&run=0&x=7.2&z=-4'], 'late-north': ['view=late&run=0&x=2&z=-13'], 'late-south': ['view=late&run=0&x=0&z=9'],
  compost: ['view=late&run=0&x=-5.6&z=10'],   walking: ['view=late', { steps: 90 }], effects: ['view=middle&run=0&x=-2.6&z=-4', { effects: true }], desktop: ['view=late&run=0&x=0&z=-2', { desktop: true }], 'spring-landscape': ['view=late&run=0&x=-2&z=0', { landscape: true }],
  beach: ['view=beach&run=0'], 'beach-north': ['view=beach&run=0&x=5.6&z=-18'], 'beach-south': ['view=beach&run=0&x=0&z=11'],
  'beach-west': ['view=beach&run=0&x=-8&z=1'], 'beach-east': ['view=beach&run=0&x=8&z=-2'], 'beach-early': ['view=beach-early&run=0&x=-5&z=1'],
  landscape: ['view=beach&run=0&x=-2&z=-6', { landscape: true }],
  // the second half of the beach
  'late-kitchen': ['view=beach-late&run=0&x=2&z=2'], 'late-castle': ['view=beach-late&run=0&x=-2&z=10'], 'late-truck': ['view=beach-late&run=0&x=6&z=12.1', { honk: true }], 'late-right': ['view=beach-late&run=0&x=8&z=4'],
  'truck-away': ['view=beach-away&run=0&x=6&z=12'], 'truck-driving': ['view=beach-away&x=3&z=11', { steps: 100 }], 'shade-ok': ['view=beach-late&run=0&x=5&z=-9.3'], 'shade-bad': ['view=beach-sun&run=0'], 'shade-b': ['view=beach-sun&run=0&x=6&z=-12'],
  pier: ['view=beach-late&run=0&x=5.6&z=-18.7'], half: ['view=beach-half&run=0'], 'half-south': ['view=beach-half&run=0&x=2&z=9'], building: ['view=beach-late&run=0&x=-1&z=8', { build: 1.3 }],
  ending: ['view=beach-late&run=0&x=-1&z=8', { done: 1.9 }], 'ending-sea': ['view=beach-late&run=0&x=-1&z=8', { done: 6.4 }], 'ending-bursts': ['view=beach-late&run=0&x=-1&z=8', { done: 8.3 }], 'ending-back': ['view=beach-late&run=0&x=-1&z=8', { done: 14 }],
  'truck-landscape': ['view=beach-late&run=0&x=5&z=11', { landscape: true }],
  ...Object.fromEntries(Array.from({ length: 23 }, (_, i) => ['forno-' + i, ['view=forno-' + i + '&run=0&x=-2&z=10.3', { scale: 1 }]])),
  'forno-animation': ['view=forno-7&run=0', { scale: 1, fornoPiece: 10 }],
  'autumn-kitchen': ['view=autumn&run=0&x=-5.7&z=-4.4', { scale: 1 }],
  'autumn-garden': ['view=autumn&run=0&x=-4.3&z=-12', { scale: 1 }],
  'autumn-barn': ['view=autumn&run=0&x=0&z=-19.1', { scale: 1 }],
  'autumn-pines': ['view=autumn&run=0&x=6.9&z=-12.6', { scale: 1 }],
  'autumn-tables': ['view=autumn&run=0&x=-6.0&z=6.7', { scale: 1 }],
  'autumn-served': ['view=autumn&run=0&x=6.1&z=-13.7', { scale: 1, served: 'tableB' }],
  'autumn-tubs': ['view=autumn&run=0&x=4.6&z=4.7', { scale: 1 }],
  'autumn-gate': ['view=autumn&run=0&x=-1.3&z=12.8', { scale: 1 }],
  'autumn-early': ['view=autumn-early&run=0', { scale: 1 }],
  autumn: ['view=autumn&run=0&x=-5.6&z=-5.0', { scale: 1 }],
  'autumn-full': ['view=autumn-full&run=0&x=4.5&z=6.8', { scale: 1 }],
  'autumn-orchard': ['view=autumn-full&run=0&x=7.0&z=9.7', { scale: 1 }],
  'feast-waiting': ['view=feast-oven&run=0&x=-4.5&z=-3.2', { scale: 1, idleCart: true }],
  'autumn-ending-barn': ['view=autumn-ending&run=0&x=0&z=-17.3', { scale: 1, endingMove: true, steps: 160 }],
  'autumn-full-north': ['view=autumn-full&run=0&x=2.9&z=-14.0', { scale: 1 }],
  'feast-order': ['view=feast-order&run=0', { scale: 1, feastEvent: 'bell' }],
  'feast-oven': ['view=feast-oven&run=0', { scale: 1 }],
  'feast-bake': ['view=feast-bake&run=0', { scale: 1 }],
  'feast-table': ['view=feast-table&run=0', { scale: 1 }],
  'feast-eat': ['view=feast-eat&run=0', { scale: 1, feastEvent: 'feast' }],
  'feast-sideways': ['view=feast-order&run=0&x=1.2', { scale: 1, landscape: true }],
  'feast-desktop': ['view=feast-eat&run=0&x=3.0&z=-0.3', { desktop: true, feastEvent: 'feast' }],
  'autumn-sideways': ['view=autumn-full&run=0&x=-4.6&z=-4.7', { scale: 1, landscape: true }],
  'autumn-wardrobe': ['view=autumn&run=0&x=-2.4&z=-7.9', { scale: 1, close: true }],
  'autumn-ending-rise': ['view=autumn-ending&run=0', { scale: 1, steps: 75 }],
  'autumn-ending': ['view=autumn-ending&run=0', { scale: 1, steps: 160 }],
  'autumn-lights': ['view=autumn-full&run=0&x=-1.7&z=10.3', { scale: 1 }],
  'autumn-ending-sideways': ['view=autumn-ending&run=0', { scale: 1, landscape: true, steps: 135 }],
  'autumn-ending-desktop': ['view=autumn-ending&run=0', { desktop: true, steps: 190 }],
};
async function castleSheet() {
  const names = [...Array.from({ length: 16 }, (_, i) => String(i)), 'done', 'animation'];
  const images = await Promise.all(names.map(async (n) => 'data:image/png;base64,' + (await readFile(out + 'world-castle-' + n + '.png')).toString('base64')));
  const browser = await launch('webkit');
  try {
    const page = await browser.newPage({ viewport: { width: 1600, height: 1410 }, deviceScaleFactor: 1 });
    await page.setContent('<body style="margin:0;background:#fff4df"><canvas width="1600" height="1410"></canvas></body>');
    await page.evaluate(async ({ images, names }) => {
      const g = document.querySelector('canvas').getContext('2d'); g.fillStyle = '#fff4df'; g.fillRect(0, 0, 1600, 1410); g.font = 'bold 22px sans-serif';
      for (let i = 0; i < images.length; i++) {
        const img = new Image(); img.src = images[i]; await img.decode(); const x = (i % 5) * 320, y = Math.floor(i / 5) * 350;
        g.drawImage(img, 145, 1180, 400, 380, x, y + 28, 300, 285); g.fillStyle = '#573d29'; g.fillText(names[i], x + 10, y + 23);
      }
    }, { images, names });
    await page.screenshot({ path: out + 'world-castle-sheet.png' }); await page.close(); console.log('castle sheet:', out + 'world-castle-sheet.png');
  } finally { await browser.close(); }
}
async function main(args) {
  if (args[0] === '--castle-sheet') { await castleSheet(); return; }
  if (args[0] === '--serve') { const s = await serve(+args[1] || 8099, '0.0.0.0'); console.log('gallery on', s.url); return; }
  const engine = ['webkit', 'chromium'].includes(args[0]) ? args.shift() : 'webkit', names = args.length ? args : Object.keys(SHOTS); await mkdir(out, { recursive: true });
  const s = await serve(), browser = await launch(engine); let bad = 0;
  try {
    for (const name of names) {
      const [query, o = {}] = SHOTS[name], { page, errors } = await openWorld(browser, s.url, query, o);
      if (o.landscape) { await page.setViewportSize({ width: 844, height: 390 }); await page.waitForFunction(() => world.w === 844); }
      const stats = await page.evaluate(({ steps = 24, effects, honk, build, done, piece, fornoPiece, close, served, feastEvent, idleCart, endingMove }) => {
        if (idleCart) { delete V.previewFeast; V.players.p2.z = -3.2; }
        if (endingMove) V.players.p1.moving = true;
        for (let i = 0; i < steps; i++) step(1 / 30);
        if (piece) { V = views['castle-' + piece](); V.players.p1.x = -1; V.players.p1.z = 10; for (let i = 0; i < 8; i++) step(1 / 30); }
        if (fornoPiece) { V = views['forno-' + fornoPiece](); for (let i = 0; i < 7; i++) step(1 / 30); }
        if (close) { V.players.p1.carry = []; world.closeUp = { x: 195, y: 180, w: 390, h: 250 }; for (let i = 0; i < 16; i++) step(1 / 30); }
        if (served) {
          const guests = V.guests.filter((g) => g.pool === served), lead = guests.find((g) => g.want), item = lead.want.item;
          for (const g of guests) { g.st = 'happy'; g.want = null; }
          world.events([{ e: 'serve', pid: 'p1', item, guest: lead.id, x: lead.x, z: lead.z }], V);
          for (let i = 0; i < 34; i++) step(1 / 30);
        }
        if (feastEvent) { world.events([{ e: feastEvent, id: 'festa', amount: 195 }], V); for (let i = 0; i < (feastEvent === 'feast' ? 13 : 18); i++) step(1 / 30); }
        if (honk) { world.events([sample().honk], V); for (let i = 0; i < 9; i++) step(1 / 30); }
        if (build) { delete V.unlocked.castle; step(1 / 30); V.unlocked.castle = true; for (let i = 0; i < build * 30; i++) step(1 / 30); }
        if (done) { world.events([sample().done], V); for (let i = 0; i < done * 30; i++) step(1 / 30); }
        if (effects) { const e = sample(); world.events([e.unlock, e.collect, e.serve, e.pay, e.emote, e.pick], V); for (let i = 0; i < 7; i++) step(1 / 30); } return world.stats(); }, o);
      const file = `${out}world-${name}${engine === 'webkit' ? '' : '-' + engine}.png`; await page.screenshot({ path: file });
      console.log(name.padEnd(14), JSON.stringify(stats), errors.length ? 'ERRORS ' + errors.slice(0, 4).join(' | ').slice(0, 1500) : 'ok'); bad += errors.length; await page.close();
    }
  } finally { await browser.close(); await s.close(); }
  process.exitCode = bad ? 1 : 0;
}
if (process.argv[1] === fileURLToPath(import.meta.url)) await main(process.argv.slice(2));

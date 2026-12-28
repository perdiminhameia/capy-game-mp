import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { assets } from '../server/assets.js';
import { start, request, tempDir } from './public-helpers.js';
import { launch } from '../scripts/pw.mjs';
import { createGameServer } from '../server/app.js';
import * as sim from '../shared/sim.js';

test('versioned files, errors, old releases and validators', async t => {
  const { port } = await start(t);
  const page = await request(port, 'GET', '/');
  const version = /\/v\/([a-f0-9]+)\/main\.js/.exec(page.text)[1];
  const prefix = `/v/${version}`;
  for (const method of ['GET', 'HEAD']) {
    const file = await request(port, method, `${prefix}/main.js`);
    assert.equal(file.status, 200);
    assert.equal(file.headers['cache-control'], 'public, max-age=31536000, immutable');
    assert.equal((await request(port, method, `${prefix}/main.js`, { headers: { 'If-None-Match': file.headers.etag } })).status, 304);
  }
  assert.equal((await request(port, 'GET', '/main.js')).headers['cache-control'], 'no-cache');
  assert.equal((await request(port, 'GET', '/v/abcdef/main.js')).headers['cache-control'], 'no-cache');
  for (const url of ['/v/not-hex/main.js', `${prefix}/index.html`, `${prefix}/`, `${prefix}//api/rooms`, `${prefix}/privacidade`, `${prefix}/../`, `${prefix}/%2e%2e/`, `${prefix}/admin`, `${prefix}/api/rooms`, `${prefix}/nothing`]) {
    const res = await request(port, 'GET', url);
    assert.equal(res.status, 404, url);
    assert.ok(!res.headers['cache-control']?.includes('immutable'), url);
  }
  assert.equal((await request(port, 'POST', `${prefix}/main.js`)).status, 405);
  assert.equal((await request(port, 'GET', `${prefix}/art/capybara.webp`)).headers['content-type'], 'image/webp');
});

test('asset hash is deterministic and includes client and shared content and names', async () => {
  const dir = await tempDir(), c = path.join(dir, 'c'), s = path.join(dir, 's');
  await fs.mkdir(c); await fs.mkdir(s);
  await fs.writeFile(path.join(c, 'main.js'), 'export {};');
  await fs.writeFile(path.join(s, 'a.js'), 'one');
  const first = (await assets(c, s, fs)).version;
  assert.equal((await assets(c, s, fs)).version, first);
  await fs.writeFile(path.join(s, 'a.js'), 'two');
  const second = (await assets(c, s, fs)).version;
  assert.notEqual(first, second);
  await fs.writeFile(path.join(c, 'main.js'), 'export const x=1;');
  assert.notEqual(second, (await assets(c, s, fs)).version);
});

for (const browserName of ['webkit', 'chromium']) test(`${browserName} loads once, plays, and reuses immutable assets`, { timeout: 60000 }, async t => {
  const { port } = await start(t, { sim: (await import('../shared/sim.js')) });
  const browser = await launch(browserName); t.after(() => browser.close());
  const context = await browser.newContext(); const page = await context.newPage();
  const errors = [], requests = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', msg => { if (msg.type() === 'error') errors.push(msg.text()); });
  page.on('request', req => requests.push(new URL(req.url()).pathname));
  const url = `http://127.0.0.1:${port}/`;
  await page.goto(url); await page.locator('#play').click();
  await page.waitForFunction(() => !document.querySelector('#game').hidden);
  assert.deepEqual(errors, []);
  const js = requests.filter(x => x.endsWith('.js'));
  assert.ok(js.length > 20);
  assert.equal(new Set(js).size, js.length);
  assert.ok(js.every(x => /^\/v\/[a-f0-9]+\//.test(x)), js.join('\n'));
  const preloaded = await page.locator('link[rel=modulepreload]').evaluateAll(nodes => nodes.map(n => new URL(n.href).pathname));
  assert.deepEqual([...preloaded].sort(), [...js].sort());
  assert.ok(!preloaded.some(x => /\/(demo|privacidade)\.js$/.test(x)));
  requests.length = 0;
  await page.goto(url); await page.waitForLoadState('load');
  const transfers = await page.evaluate(() => performance.getEntriesByType('resource').filter(x => new URL(x.name).pathname.startsWith('/v/') && x.transferSize > 0).map(x => [x.name, x.transferSize]));
  assert.deepEqual(transfers, []);
  assert.deepEqual(errors, []);
});

test('home keeps its disk page and has no version paths', async t => {
  const home = await createGameServer({ port: 0, host: '127.0.0.1', dataDir: await tempDir(), sim });
  t.after(() => home.close());
  const page = await request(home.port, 'GET', '/');
  assert.equal(page.text, await fs.readFile('client/index.html', 'utf8'));
  assert.equal((await request(home.port, 'GET', '/v/abcd/main.js')).status, 404);
});

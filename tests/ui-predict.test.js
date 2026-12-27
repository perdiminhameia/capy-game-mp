import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { late } from './fixtures.js';

// predict.js imports shared files by the browser's absolute paths: point them at the folder.
const root = new URL('../', import.meta.url).href;
const source = (await readFile(new URL('../client/predict.js', import.meta.url), 'utf8')).replaceAll("'/shared/", `'${root}shared/`);
const { Predictor } = await import(`data:text/javascript,${encodeURIComponent(source)}`);

const settle = (from, server, seconds = 3) => {
  const sent = [], S = late(), p = new Predictor((m) => sent.push(m));
  p.place(from);
  for (let t = 0; t < seconds; t += 1 / 60) p.update(S, server, { x: 0, z: 0 }, 1 / 60);
  return { gap: Math.hypot(p.pos.x - server.x, p.pos.z - server.z), sent };
};

test('a player pushed to the other side of a new pool ends where the server has them', () => {
  const { gap, sent } = settle({ x: 4.4, z: 0.8, ry: 0 }, { x: 4.4, z: -3.6 });
  assert.ok(gap < 0.06, `still ${gap} m apart`);
  assert.ok(sent.length < 15);
});

test('a small disagreement slides away', () => {
  assert.ok(settle({ x: 0, z: 8, ry: 0 }, { x: 0.6, z: 8 }).gap < 0.06);
});

// Everything a player reads is Brazilian Portuguese (AGENTS.md). Names are not translated: Capybara Springs, Spring.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { ITEMS, PLACES, FIRST_ROOM_NAME, ROOM_NAME_MAX } from '../shared/config.js';
import { CLOTHES } from '../shared/wardrobe.js';

const read = (file) => readFile(new URL('../' + file, import.meta.url), 'utf8');
const ENGLISH = /\b(the|is|are|was|your|you|to|of|and|with|this|that|it|its|again|please|wait|try|enter|play|keep|make|new|delete|cancel|close|open|locked|full|leave|copy|copied|invite|reload|loading|unlocked|upgraded|upgrades?|throw|away|items|orange|juice|egg|tree|pool|hens?|monkey|waiter|cashier|picker|more|golden|bigger|faster|carry|everyone|everything|helpers?|joined|left|here|couldn't|didn't|can't|isn't|coins?|name|rooms?|guest|drag|pick|bring|collect|stand|server|save|file|start(ed|ing)?|stopped|running|failed|could|not|easy|medium|hard|summer|autumn|winter|season[s]?|level|choose|countdown|travel|arrive|stay|beach|vendor|freezer|soon)\b/i;
const NAMES = /Capybara Springs|Master Chef|\bSprings?\b/g;
const english = (texts) => texts.map((t) => t.replace(NAMES, '').replace(/[\w.]+\.json/g, '').trim()).filter((t) => ENGLISH.test(t));

// Literals that people read: with a capital first letter, or words after a value (`${name} saiu`).
export function sentences(source) {
  const code = source.replace(/\.key === '\w+'/g, '').replace(/^\s*\/\/.*$/gm, '').replace(/([;{},]\s+)\/\/ .*$/gm, '$1');
  const out = [];
  for (const [, , text] of code.matchAll(/(['"`])((?:\\.|(?!\1)[^\\\n])*)\1/g)) {
    const plain = text.replace(/\\(.)/g, '$1').replace(/\$\{[^}]*\}/g, '…');
    if (/^[^\p{L}…]*\p{Lu}\p{L}*[\p{L} ]/u.test(plain) || /^… \p{L}/u.test(plain) || /^\+?… /u.test(plain)) out.push(plain);
  }
  return out;
}

test('the check itself notices English and lets Portuguese and names pass', () => {
  assert.deepEqual(english(sentences("a('Try again.'); b(`${n} is full`); c('Tente de novo.'); d('Capybara Springs'); e('room-row full');")), ['Try again.', '… is full']);
});

test('names and descriptions in the game are Portuguese', () => {
  const texts = [FIRST_ROOM_NAME, ...Object.values(PLACES).flatMap((p) => [p.name, p.level, p.about,
    ...Object.values(p.unlocks).map((x) => x.name), ...Object.values(p.upgrades).flatMap((x) => [x.name, x.about])]),
    ...Object.values(ITEMS).map((x) => x.name), ...Object.values(CLOTHES).map((x) => x.name)];
  assert.deepEqual(english(texts), []);
});

test('the page is Portuguese, also for screen readers', async () => {
  const html = await read('client/index.html');
  assert.match(html, /<html lang="pt-BR">/);
  assert.ok(html.includes(`id="newRoomName" maxlength="${ROOM_NAME_MAX}"`));
  const body = html.slice(html.indexOf('<body>')).replace(/<script[\s\S]*?<\/script>/g, '');
  const texts = [...body.replace(/<[^>]+>/g, '\n').split('\n'), ...[...body.matchAll(/(?:placeholder|aria-label|alt|title)="([^"]*)"/g)].map((m) => m[1])].filter(Boolean);
  assert.ok(texts.length > 30);
  assert.deepEqual(english(texts), []);
});

test('messages in the client code are Portuguese', async () => {
  for (const file of ['client/main.js', 'client/hud.js', 'client/rooms.js', 'client/net.js', 'client/public-rooms.js', 'client/privacidade.js', 'client/wardrobe.js', 'client/closet.js', 'client/keep.js', 'client/world/sprites.js']) assert.deepEqual(english(sentences(await read(file))), [], file);
  assert.ok(sentences(await read('client/rooms.js')).length > 25);
});

test('the admin page and its script are Portuguese', async () => {
  const html = await read('server/admin.html');
  assert.match(html, /<html lang="pt-BR">/);
  const body = html.slice(html.indexOf('<body>')).replace(/<script[\s\S]*?<\/script>/g, '');
  const texts = [...body.replace(/<[^>]+>/g, '\n').split('\n'), ...[...body.matchAll(/(?:aria-label|alt|title)="([^"]*)"/g)].map((m) => m[1])].filter(Boolean);
  assert.ok(texts.length > 10);
  assert.deepEqual(english(texts), []);
  assert.deepEqual(english(sentences(await read('server/admin-page.js'))), []);
});

test('terminal messages and the README are Portuguese', async () => {
  for (const file of ['server/server.js', 'server/app.js', 'server/room.js', 'server/rooms.js', 'server/files.js',
    'server/public.js', 'server/public-rooms.js', 'server/limits.js', 'server/admin.js', 'server/usage.js', 'server/admin-page.js']) {
    // what log(), print and why say, whatever their first letter; developers' errors about the code itself may stay English
    const said = [...(await read(file)).matchAll(/(?:log\('[\w-]+', |leaveAlone\([\w.]+, |wrong\(|giveUp\(|const err = new Error\(|console\.\w+\(|stdout\.write\(\s*|why: |SAVE_\w+: |why \?\? |basename\(file\)\} )(['"`]?)((?:\\.|(?!\1)[^\\\n])+)\1/g)]
      .map((m) => m[2].replace(/\$\{[^}]*\}/g, '…'));
    assert.deepEqual(english(said.filter((t) => / \p{L}/u.test(t) && !/^[\w.]+\(/.test(t))), [], file);
  }
  const readme = (await read('README.md')).replace(/```[\s\S]*?```|`[^`]*`|\]\([^)]*\)/g, '');
  assert.deepEqual(english(readme.split('\n')).filter((l) => !/Playwright|Code/.test(l)), []);
});

test('the privacy page is Portuguese', async () => {
  const html = await read('client/privacidade.html');
  assert.deepEqual(english(html.replace(/<[^>]+>/g, '\n').split('\n')), []);
});

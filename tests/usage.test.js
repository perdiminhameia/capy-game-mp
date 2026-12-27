// Usage readings: the São Paulo month, counters across restarts and resets, warnings and alerts, persistence.
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { createUsage } from '../server/usage.js';

const DIR = '/tmp/capy-usage-test';
const flush = async () => { for (let i = 0; i < 12; i++) await new Promise((r) => setImmediate(r)); };

// An fsp that keeps files in memory and remembers how it was called.
function memoryFsp(initial = {}, statfsResult = null) {
  const store = new Map(Object.entries(initial));
  const calls = [];
  const fsp = {
    store, calls,
    async readFile(p) {
      if (!store.has(p)) { const err = new Error('missing'); err.code = 'ENOENT'; throw err; }
      return store.get(p);
    },
    async mkdir() {},
    async open(p) {
      calls.push(['open', p]);
      return {
        async writeFile(data) { store.set(p, String(data)); },
        async sync() {},
        async close() {},
      };
    },
    async rename(from, to) {
      calls.push(['rename', from, to]);
      if (!store.has(from)) { const err = new Error('missing'); err.code = 'ENOENT'; throw err; }
      store.set(to, store.get(from));
      store.delete(from);
    },
  };
  if (statfsResult) fsp.statfs = async () => { calls.push(['statfs']); return statfsResult; };
  return fsp;
}

// /proc answers as text; changing the map changes what the next sample sees.
function proc(initial = {}) {
  const files = new Map(Object.entries(initial));
  const readText = async (p) => {
    if (!files.has(p)) { const err = new Error('missing'); err.code = 'ENOENT'; throw err; }
    return files.get(p);
  };
  return { files, readText };
}

const netDev = (eth0, lo = [9_000_000, 9_000_000]) => [
  'Inter-|   Receive                                                |  Transmit',
  ' face |bytes    packets errs drop fifo frame compressed multicast|bytes    packets errs drop fifo colls carrier compressed',
  `    lo: ${lo[0]} 10 0 0 0 0 0 0 ${lo[1]} 10 0 0 0 0 0 0`,
  `  eth0: ${eth0[0]} 20 0 0 0 0 0 0 ${eth0[1]} 20 0 0 0 0 0 0`,
  '',
].join('\n');

const meminfo = (totalKB, availableKB) => `MemTotal:       ${totalKB} kB\nMemAvailable:   ${availableKB} kB\n`;

// /proc/self/stat: utime and stime are the 12th and 13th fields after the closing parenthesis.
const selfStat = (ticks) => `42 (capybara) S 0 0 0 -1 4194304 100 0 0 0 0 ${ticks} 0 0 0 20 0 1 0`;

const quietGame = { status: () => ({ players: 1, maxPlayers: 100, rooms: 1, maxRooms: 5000 }) };

async function make(t, { fsp = memoryFsp(), files = {}, nowMs = Date.UTC(2027, 0, 10, 12), game = quietGame, alert, trafficLimitGB = 2000 } = {}) {
  const p = proc(files);
  let monoMs = 0;
  let nowVal = nowMs;
  const usage = createUsage({
    dataDir: DIR, trafficLimitGB, game, alert, fsp, readText: p.readText,
    now: () => nowVal,
    mono: () => monoMs,
  });
  t.after(async () => usage.close());
  await flush();
  return {
    usage, files: p.files, fsp,
    setNow: (v) => { nowVal = v; },
    sample: async () => { monoMs += 10_001; usage.read(); await flush(); },
  };
}

test('the month is the São Paulo calendar month', async (t) => {
  // 02:30 UTC is 23:30 in São Paulo (UTC-3): still December.
  const { usage } = await make(t, { nowMs: Date.UTC(2027, 0, 1, 2, 30) });
  assert.equal(usage.read().traffic.month, '2026-12');
});

test('traffic sums deltas of every interface but lo', async (t) => {
  const ctx = await make(t, { files: { '/proc/net/dev': netDev([1000, 500]) } });
  assert.equal(ctx.usage.read().traffic.bytes, 0, 'the first sample only sets the baseline');
  ctx.files.set('/proc/net/dev', netDev([1500, 800], [9_999_999, 9_999_999]));
  await ctx.sample();
  assert.equal(ctx.usage.read().traffic.bytes, 800, '500 + 300, the loopback ignored');
  assert.equal(ctx.usage.read().traffic.limit, 2_000_000_000_000);
});

test('traffic survives a restart in the middle of a month', async (t) => {
  const fsp = memoryFsp();
  const first = await make(t, { fsp, files: { '/proc/net/dev': netDev([1000, 500]) } });
  first.files.set('/proc/net/dev', netDev([1500, 800]));
  await first.sample();
  assert.equal(first.usage.read().traffic.bytes, 800);
  await first.usage.close();

  const second = await make(t, { fsp, files: { '/proc/net/dev': netDev([2000, 1000]) } });
  assert.equal(second.usage.read().traffic.bytes, 1500, 'the saved bytes plus the first delta after the restart');
  second.files.set('/proc/net/dev', netDev([2100, 1050]));
  await second.sample();
  assert.equal(second.usage.read().traffic.bytes, 1650, 'and the next delta on top');
});

test('a counter lower than before means it restarted', async (t) => {
  const ctx = await make(t, { files: { '/proc/net/dev': netDev([5000, 5000]) } });
  ctx.files.set('/proc/net/dev', netDev([100, 50]));
  await ctx.sample();
  assert.equal(ctx.usage.read().traffic.bytes, 150, 'what the counter shows now is traffic since the reboot');
});

test('crossing into a new month in São Paulo starts the traffic again', async (t) => {
  const ctx = await make(t, { files: { '/proc/net/dev': netDev([1000, 500]) }, nowMs: Date.UTC(2027, 0, 31, 23) });
  assert.equal(ctx.usage.read().traffic.month, '2027-01');
  ctx.files.set('/proc/net/dev', netDev([1500, 800]));
  await ctx.sample();
  assert.equal(ctx.usage.read().traffic.bytes, 800);
  ctx.setNow(Date.UTC(2027, 1, 1, 3, 30)); // 00:30 in São Paulo on the 1st of February
  ctx.files.set('/proc/net/dev', netDev([1700, 900]));
  await ctx.sample();
  assert.equal(ctx.usage.read().traffic.month, '2027-02');
  assert.equal(ctx.usage.read().traffic.bytes, 300, 'only the delta after the month changed');
});

test('a damaged usage.json starts again from zero and says so', async (t) => {
  const errors = [];
  const original = console.error;
  console.error = (...args) => errors.push(args.join(' '));
  try {
    const ctx = await make(t, { fsp: memoryFsp({ [path.join(DIR, 'usage.json')]: '{not json' }) });
    assert.equal(ctx.usage.read().traffic.bytes, 0);
    assert.ok(ctx.usage.read().history.length <= 1, 'nothing from the damaged file, only the fresh sample');
    assert.ok(errors.some((line) => line.includes('usage.json') && line.includes('estragado')), 'the damage is logged');
  } finally {
    console.error = original;
  }
});

test('missing /proc files disturb nothing', async (t) => {
  const ctx = await make(t, { fsp: memoryFsp(), files: {} }); // every readText throws
  const read = ctx.usage.read();
  assert.equal(read.cpu, 0);
  assert.equal(read.traffic.bytes, 0);
  assert.equal(read.disk.total, 0);
  assert.equal(typeof read.memory.total, 'number');
  await ctx.sample();
  assert.equal(ctx.usage.read().cpu, 0);
});

test('the cpu reading is this process over the last minute', async (t) => {
  const ctx = await make(t, { files: { '/proc/self/stat': selfStat(1000) } });
  assert.equal(ctx.usage.read().cpu, 0, 'one sample is only a baseline');
  ctx.files.set('/proc/self/stat', selfStat(1100));
  await ctx.sample();
  assert.ok(Math.abs(ctx.usage.read().cpu - 0.1) < 0.001, '100 ticks in 10 seconds at 100 ticks per second');
});

test('memory and disk come from /proc and statfs', async (t) => {
  const ctx = await make(t, {
    fsp: memoryFsp({}, { bsize: 1024, blocks: 1000, bfree: 200 }),
    files: { '/proc/meminfo': meminfo(1_000_000, 200_000) },
  });
  const read = ctx.usage.read();
  assert.equal(read.memory.total, 1_000_000 * 1024);
  assert.equal(read.memory.used, 800_000 * 1024);
  assert.equal(typeof read.memory.process, 'number');
  assert.equal(read.disk.total, 1024 * 1000);
  assert.equal(read.disk.used, 1024 * 800);
});

test('history holds one entry every 5 minutes, for 24 h', async (t) => {
  const ctx = await make(t, { game: { status: () => ({ players: 4, maxPlayers: 100, rooms: 1, maxRooms: 5000 }) } });
  assert.equal(ctx.usage.read().history.length, 1);
  ctx.sample(); // 10 s later: no new entry
  assert.equal(ctx.usage.read().history.length, 1);
  // jump 6 minutes in mono time and let a sample land
  for (let i = 0; i < 36; i++) await ctx.sample(); // 36 * 10 s = 6 minutes
  assert.equal(ctx.usage.read().history.length, 2);
  assert.equal(ctx.usage.read().history.at(-1).players, 4);
  // a day later the old entries are gone
  ctx.setNow(Date.UTC(2027, 0, 12, 12));
  for (let i = 0; i < 31; i++) await ctx.sample();
  assert.ok(ctx.usage.read().history.every((entry) => entry.at >= Date.UTC(2027, 0, 11, 12)), 'only the last 24 h');
});

test('warnings at 70 % of players, memory, disk, traffic and rooms', async (t) => {
  const ctx = await make(t, {
    trafficLimitGB: 0.001, // 1,000,000 bytes
    fsp: memoryFsp({}, { bsize: 1024, blocks: 1000, bfree: 200 }), // 80 % of the disk
    files: {
      '/proc/meminfo': meminfo(1_000_000, 200_000), // 80 % of the memory
      '/proc/net/dev': netDev([10, 10]),
    },
    game: { status: () => ({ players: 80, maxPlayers: 100, rooms: 4000, maxRooms: 5000 }) },
  });
  ctx.files.set('/proc/net/dev', netDev([810_010, 10])); // 810,000 bytes: 81 % of the limit
  await ctx.sample();
  const warnings = ctx.usage.read().warnings;
  assert.ok(warnings.some((w) => w.includes('jogando')), warnings.join(' | '));
  assert.ok(warnings.some((w) => w.includes('memória')), warnings.join(' | '));
  assert.ok(warnings.some((w) => w.includes('disco')), warnings.join(' | '));
  assert.ok(warnings.some((w) => w.includes('tráfego')), warnings.join(' | '));
  assert.ok(warnings.some((w) => w.includes('salas')), warnings.join(' | '));
  assert.ok(!warnings.some((w) => w.includes('processador')), 'the cpu warning needs 5 minutes');
});

test('the processor warns only after 5 minutes at or above 70 %', async (t) => {
  const ctx = await make(t, { files: { '/proc/self/stat': selfStat(1000) } });
  let ticks = 1000;
  for (let i = 0; i < 30; i++) {
    ticks += 7000; // 700 ticks per second of one core: cpu stays at 1
    ctx.files.set('/proc/self/stat', selfStat(ticks));
    await ctx.sample();
    assert.ok(!ctx.usage.read().warnings.some((w) => w.includes('processador')), `after ${i + 1} samples`);
  }
  ticks += 7000;
  ctx.files.set('/proc/self/stat', selfStat(ticks));
  await ctx.sample(); // past 5 minutes since the first high sample
  assert.ok(ctx.usage.read().warnings.some((w) => w.includes('processador')));
});

test('an alert goes out once when a warning begins, again at the earliest after 6 h', async (t) => {
  const sent = [];
  const ctx = await make(t, {
    game: { status: () => ({ players: 80, maxPlayers: 100, rooms: 1, maxRooms: 5000 }) },
    alert: (text) => sent.push(text),
  });
  assert.equal(sent.length, 1);
  await ctx.sample();
  assert.equal(sent.length, 1, 'no repeat while the warning stays');
  // 6 hours pass in mono time, one sample at a time is not needed: the next sample alerts again
  for (let i = 0; i < 2160; i++) await ctx.sample();
  assert.equal(sent.length, 2);
  await ctx.sample();
  assert.equal(sent.length, 2, 'and not again right away');
});

test('an alert that throws or hangs disturbs nothing', async (t) => {
  let calls = 0;
  const ctx = await make(t, {
    game: { status: () => ({ players: 80, maxPlayers: 100, rooms: 1, maxRooms: 5000 }) },
    alert: () => { calls += 1; throw new Error('no way out'); },
  });
  assert.equal(calls, 1);
  await ctx.sample();
  assert.equal(calls, 1);
  assert.equal(ctx.usage.read().warnings.length, 1, 'the reading still works');

  const hanging = await make(t, {
    game: { status: () => ({ players: 80, maxPlayers: 100, rooms: 1, maxRooms: 5000 }) },
    alert: () => new Promise(() => {}), // never resolves
  });
  await hanging.sample();
  assert.equal(hanging.usage.read().warnings.length, 1);
});

test('usage.json is written by a temporary file and a rename', async (t) => {
  const ctx = await make(t, { files: { '/proc/net/dev': netDev([1000, 500]) } });
  ctx.files.set('/proc/net/dev', netDev([1500, 800]));
  await ctx.sample();
  const writes = ctx.fsp.calls.filter(([kind]) => kind === 'open' || kind === 'rename');
  const lastWrite = writes.at(-2);
  const lastRename = writes.at(-1);
  assert.equal(lastWrite[0], 'open');
  assert.match(lastWrite[1], /\.tmp-/);
  assert.equal(lastRename[0], 'rename');
  assert.equal(lastRename[1], lastWrite[1]);
  assert.equal(lastRename[2], path.join(DIR, 'usage.json'));
  assert.ok(!ctx.fsp.store.has(lastWrite[1]), 'no temporary file left behind');
  const saved = JSON.parse(ctx.fsp.store.get(path.join(DIR, 'usage.json')));
  assert.equal(saved.bytes, 800);
  assert.equal(saved.month, '2027-01');
});

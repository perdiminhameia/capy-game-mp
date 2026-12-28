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
    jump: async (ms) => { monoMs += ms; usage.read(); await flush(); },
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
  assert.equal(second.usage.read().traffic.bytes, 1500, 'the saved bytes plus the first delta against the saved counters');
  second.files.set('/proc/net/dev', netDev([2100, 1050]));
  await second.sample();
  assert.equal(second.usage.read().traffic.bytes, 1650, 'and the next delta on top');
});

test('a reboot between restarts counts the counter from zero', async (t) => {
  const fsp = memoryFsp();
  const first = await make(t, { fsp, files: { '/proc/net/dev': netDev([1000, 1000]) } });
  await first.usage.close();
  const second = await make(t, { fsp, files: { '/proc/net/dev': netDev([500, 500]) } });
  assert.equal(second.usage.read().traffic.bytes, 1000, 'the counter restarted, so what it shows now is traffic since the reboot');
});

test('a load that arrives after the first sample merges once, against the first sample', async (t) => {
  const fsp = memoryFsp();
  const originalRead = fsp.readFile;
  fsp.readFile = (p, enc) => new Promise((resolve) => {
    setTimeout(() => {
      if (p.endsWith('usage.json')) {
        resolve(JSON.stringify({ version: 1, month: '2027-01', bytes: 800, lastCounters: { eth0: { rx: 0, tx: 0 } }, history: [] }));
      } else {
        originalRead(p, enc).then(resolve, reject);
      }
    }, 1200);
  });
  const ctx = await make(t, { fsp, files: { '/proc/net/dev': netDev([1000, 1000]) } });
  await new Promise((resolve) => setTimeout(resolve, 1600)); // the first sample baselined, then the file arrived
  assert.equal(ctx.usage.read().traffic.bytes, 2800, 'the saved bytes plus the gap from the saved counters to the first sample');
  ctx.files.set('/proc/net/dev', netDev([1100, 1200]));
  await ctx.sample();
  assert.equal(ctx.usage.read().traffic.bytes, 3100, 'the next deltas count on top');
  await ctx.sample();
  assert.equal(ctx.usage.read().traffic.bytes, 3100, 'the merge happens once, never twice');
});

test('a readFile and a statfs that never settle are started only once, however many samples', async (t) => {
  let readCalls = 0;
  let statfsCalls = 0;
  const fsp = {
    async mkdir() {},
    async open() { return { async writeFile() {}, async sync() {}, async close() {} }; },
    async rename() {},
    readFile() { readCalls += 1; return new Promise(() => {}); },
    statfs() { statfsCalls += 1; return new Promise(() => {}); },
  };
  const ctx = await make(t, { fsp, files: {} });
  for (let i = 0; i < 10; i++) {
    await ctx.jump(10_001);
    await new Promise((resolve) => setTimeout(resolve, i === 0 ? 2200 : 1200));
  }
  assert.equal(readCalls, 1, 'one pending readFile at a time');
  assert.equal(statfsCalls, 1, 'one pending statfs at a time');
});

test('a damaged file is logged even after an earlier read error', async (t) => {
  const errors = [];
  const original = console.error;
  console.error = (...args) => errors.push(args.join(' '));
  try {
    const fsp = memoryFsp({ [path.join(DIR, 'usage.json')]: '{not json' });
    const originalRead = fsp.readFile;
    let calls = 0;
    fsp.readFile = async (p, enc) => {
      calls += 1;
      if (calls === 1) { const err = new Error('denied'); err.code = 'EACCES'; throw err; }
      return originalRead(p, enc);
    };
    const ctx = await make(t, { fsp });
    await ctx.sample(); // the retry finds the damaged file
    assert.ok(errors.some((line) => line.includes('não consegui ler')), 'the read error was logged');
    assert.ok(errors.some((line) => line.includes('estragado')), 'and the damaged file too');
  } finally {
    console.error = original;
  }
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

test('a warning hovering around 70 % alerts once in 6 h, whether or not it cleared', async (t) => {
  let players = 80;
  const sent = [];
  const ctx = await make(t, {
    game: { status: () => ({ players, maxPlayers: 100, rooms: 1, maxRooms: 5000 }) },
    alert: (text) => sent.push(text),
  });
  assert.equal(sent.length, 1);
  // 70, 69, 70, 69...: the warning begins and clears every sample, but no new alert goes out
  for (const next of [69, 80, 69, 80, 69, 80]) {
    players = next;
    await ctx.sample();
  }
  assert.equal(sent.length, 1, 'one alert per kind of warning in 6 h, flap or not');
  await ctx.jump(6 * 3600_000 + 1);
  assert.equal(sent.length, 2, 'and again after 6 h');
});

test('a hanging disk call stops neither sampling nor close()', async (t) => {
  const fsp = {
    async readFile() { return new Promise(() => {}); }, // usage.json never answers
    async mkdir() {},
    async open() { return { async writeFile() {}, async sync() {}, async close() {} }; },
    async rename() {},
    statfs: () => new Promise(() => {}), // disk reading never answers
  };
  const ctx = await make(t, { fsp, files: {} });
  await new Promise((resolve) => setTimeout(resolve, 2600)); // the first sample waits 1 s on the load, then 1 s on statfs
  assert.equal(ctx.usage.read().history.length, 1, 'a sample landed despite hanging disk calls');
  await ctx.sample();
  assert.ok(ctx.usage.read().history.length >= 1, 'and sampling goes on');
  const started = Date.now();
  const closing = ctx.usage.close();
  assert.strictEqual(ctx.usage.close(), closing, 'a second close() returns the same promise');
  await closing;
  assert.ok(Date.now() - started < 2000, 'close() ends within 2 s');
});

test('no second write to the temporary file while the first one hangs', async (t) => {
  const calls = [];
  const fsp = {
    async readFile() { const err = new Error('missing'); err.code = 'ENOENT'; throw err; },
    async mkdir() {},
    async open(p) {
      calls.push(['open', p]);
      return { async writeFile() {}, sync: () => new Promise(() => {}), async close() {} };
    },
    async rename() {},
  };
  const ctx = await make(t, { fsp, files: {} });
  await ctx.sample();
  await ctx.sample();
  assert.equal(calls.filter(([kind]) => kind === 'open').length, 1, 'the hanging write is not duplicated');
  const started = Date.now();
  await ctx.usage.close();
  assert.ok(Date.now() - started < 2000, 'close() ends within 2 s even with a hanging write');
});

test('an unreadable usage.json is not overwritten; what was counted meanwhile adds up later', async (t) => {
  const fsp = memoryFsp();
  const originalRead = fsp.readFile;
  let readable = false;
  fsp.readFile = async (p, enc) => {
    if (!readable && p.endsWith('usage.json')) { const err = new Error('denied'); err.code = 'EACCES'; throw err; }
    return originalRead(p, enc);
  };
  const ctx = await make(t, { fsp, files: { '/proc/net/dev': netDev([1000, 500]) } });
  ctx.files.set('/proc/net/dev', netDev([1500, 800]));
  await ctx.sample();
  assert.equal(ctx.usage.read().traffic.bytes, 800, 'counted in memory meanwhile');
  assert.equal(fsp.calls.filter(([kind]) => kind === 'open' || kind === 'rename').length, 0, 'nothing was written over the unreadable file');
  // the file becomes readable again, with bytes counted before the outage
  fsp.store.set(path.join(DIR, 'usage.json'), JSON.stringify({
    version: 1, month: '2027-01', bytes: 500, lastCounters: { eth0: { rx: 1000, tx: 500 } }, history: [],
  }));
  readable = true;
  await ctx.sample();
  await ctx.sample();
  assert.equal(ctx.usage.read().traffic.bytes, 1300, 'the saved bytes plus what was counted meanwhile');
  const saved = JSON.parse(fsp.store.get(path.join(DIR, 'usage.json')));
  assert.equal(saved.bytes, 1300, 'and the merged total is saved');
});

test('traffic while the server was down counts also when the first read fails and a retry works', async (t) => {
  const fsp = memoryFsp({});
  fsp.store.set(path.join(DIR, 'usage.json'), JSON.stringify({
    version: 1, month: '2027-01', bytes: 100, lastCounters: { eth0: { rx: 0, tx: 0 } }, history: [],
  }));
  const originalRead = fsp.readFile;
  let failures = 1;
  fsp.readFile = async (p, enc) => {
    if (p.endsWith('usage.json') && failures-- > 0) { const err = new Error('too many files'); err.code = 'EMFILE'; throw err; }
    return originalRead(p, enc);
  };
  const ctx = await make(t, { fsp, files: { '/proc/net/dev': netDev([1000, 1000]) } });
  await ctx.sample();
  await ctx.sample();
  assert.equal(ctx.usage.read().traffic.bytes, 2100);
});

test('interfaces that vanish are forgotten, and the first sample is only a baseline', async (t) => {
  const two = (eth0, wlan) => [
    'Inter-|   Receive                                                |  Transmit',
    ' face |bytes    packets errs drop fifo frame compressed multicast|bytes    packets errs drop fifo colls carrier compressed',
    `  eth0: ${eth0[0]} 1 0 0 0 0 0 0 ${eth0[1]} 1 0 0 0 0 0 0`,
    ` wlan0: ${wlan[0]} 1 0 0 0 0 0 0 ${wlan[1]} 1 0 0 0 0 0 0`,
    '',
  ].join('\n');
  const one = (eth0) => [
    'Inter-|   Receive                                                |  Transmit',
    ' face |bytes    packets errs drop fifo frame compressed multicast|bytes    packets errs drop fifo colls carrier compressed',
    `  eth0: ${eth0[0]} 1 0 0 0 0 0 0 ${eth0[1]} 1 0 0 0 0 0 0`,
    '',
  ].join('\n');
  const ctx = await make(t, { files: { '/proc/net/dev': two([1000, 1000], [5000, 5000]) } });
  assert.equal(ctx.usage.read().traffic.bytes, 0, 'no earlier counters: the first sample only sets the baseline');
  ctx.files.set('/proc/net/dev', one([1100, 1200])); // wlan0 is gone
  await ctx.sample();
  assert.equal(ctx.usage.read().traffic.bytes, 300, 'only eth0 counts');
  const saved = JSON.parse(ctx.fsp.store.get(path.join(DIR, 'usage.json')));
  assert.deepEqual(Object.keys(saved.lastCounters), ['eth0'], 'the vanished interface was dropped');
  // wlan0 returns with huge counters: a baseline again, not a huge delta
  ctx.files.set('/proc/net/dev', two([1100, 1200], [999_999, 999_999]));
  await ctx.sample();
  assert.equal(ctx.usage.read().traffic.bytes, 300);
  ctx.files.set('/proc/net/dev', two([1150, 1250], [1_000_050, 1_000_050]));
  await ctx.sample();
  assert.equal(ctx.usage.read().traffic.bytes, 502, 'and the next deltas count normally');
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

test('counts different phones and addresses per São Paulo day, and writes down nothing but the numbers', async (t) => {
  const fsp = memoryFsp();
  const ctx = await make(t, { fsp, nowMs: Date.UTC(2027, 0, 11, 2, 30) }); // 23:30 on the 10th in São Paulo
  ctx.usage.came('phone-one', '198.51.100.7');
  ctx.usage.came('phone-one', '198.51.100.7');
  ctx.usage.came('phone-two', '198.51.100.7');
  ctx.usage.came('phone-one', '203.0.113.9'); // the same phone, now on 4G
  assert.deepEqual(ctx.usage.read().days, [{ day: '2027-01-10', phones: 2, addresses: 2 }]);
  ctx.setNow(Date.UTC(2027, 0, 11, 3, 30));
  ctx.usage.came('phone-one', '203.0.113.9');
  await ctx.sample();
  assert.equal(ctx.usage.read().today, '2027-01-11');
  assert.deepEqual(ctx.usage.read().days, [{ day: '2027-01-10', phones: 2, addresses: 2 }, { day: '2027-01-11', phones: 1, addresses: 1 }]);
  await ctx.usage.close();
  const text = fsp.store.get(path.join(DIR, 'usage.json'));
  assert.deepEqual(JSON.parse(text).days, [{ day: '2027-01-10', phones: 2, addresses: 2 }, { day: '2027-01-11', phones: 1, addresses: 1 }]);
  assert.doesNotMatch(text, /phone-|198\.51|203\.0|today|key/);

  // a restart keeps the numbers, and files from before there were days still load
  const again = await make(t, { fsp, nowMs: Date.UTC(2027, 0, 11, 4) });
  await again.sample();
  again.usage.came('phone-three', '192.0.2.1');
  assert.deepEqual(again.usage.read().days.at(-1), { day: '2027-01-11', phones: 2, addresses: 2 });
  await again.usage.close();
  const { days, ...old } = JSON.parse(fsp.store.get(path.join(DIR, 'usage.json')));
  assert.equal(days.length, 2);
  const oldFsp = memoryFsp({ [path.join(DIR, 'usage.json')]: JSON.stringify({ ...old, bytes: 4321 }) });
  const older = await make(t, { fsp: oldFsp, nowMs: Date.UTC(2027, 0, 11, 4) });
  await older.sample();
  assert.deepEqual([older.usage.read().days, older.usage.read().traffic.bytes], [[], 4321]);
});

test('who came before a slow file is read adds up; damaged days are left out; 60 days are kept', async (t) => {
  const days = Array.from({ length: 70 }, (_, i) => ({ day: new Date(Date.UTC(2026, 10, 2 + i)).toISOString().slice(0, 10), phones: 5, addresses: 3 }));
  const fsp = memoryFsp({ [path.join(DIR, 'usage.json')]: JSON.stringify({ version: 1, month: '2027-01', bytes: 0, lastCounters: {}, history: [], days: [...days, { day: 'x', phones: 1, addresses: 1 }, { day: { toString: 1 }, phones: 1, addresses: 1 }, null] }) });
  const read = fsp.readFile;
  let release;
  const gate = new Promise((resolve) => { release = resolve; });
  fsp.readFile = async (...args) => { await gate; return read(...args); };
  const ctx = await make(t, { fsp });
  ctx.usage.came('phone-one', '198.51.100.7');
  release();
  await flush();
  const got = ctx.usage.read().days;
  assert.equal(got.length, 60);
  assert.deepEqual(got.at(-1), { day: '2027-01-10', phones: 6, addresses: 4 });
});

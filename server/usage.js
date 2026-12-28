// Usage readings for the owner's page: how much of one core this process uses, memory, disk, traffic this month,
// and warnings when something passes 70 %. Failures here never disturb the game: every read is guarded.
import fsPromises from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { createHmac, randomBytes } from 'node:crypto';
import { performance } from 'node:perf_hooks';

const SAMPLE_MS = 10_000; // how often a reading is taken
const CPU_WINDOW_MS = 60_000; // the cpu reading covers the last minute
const HISTORY_MS = 300_000; // one history entry every 5 minutes
const HISTORY_WINDOW_MS = 86_400_000; // 24 h of history
const WARN_RATIO = 0.7;
const CPU_WARN_MS = 300_000; // the processor must stay high for 5 minutes
const ALERT_REPEAT_MS = 6 * 3600_000;
const LOAD_TIMEOUT_MS = 1_000; // a disk call that hangs must not stop sampling
const STATFS_TIMEOUT_MS = 1_000;
const CLOSE_WAIT_MS = 900; // close() ends within 2 s whatever happens
const MONTH_RE = /^\d{4}-\d{2}$/;
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const KEEP_DAYS = 60;
const MAX_A_DAY = 100_000; // different phones or addresses told apart in one day; more are not counted

const isPlainObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const isFiniteNumber = (v) => typeof v === 'number' && Number.isFinite(v);
const nonNegative = (v) => isFiniteNumber(v) && v >= 0;

// Waits for a promise, or gives up after ms. The caller moves on, but the promise itself is not cancelled:
// whoever owns it still uses its result when it arrives.
const withTimeout = (promise, ms) => Promise.race([
  Promise.resolve(promise).then(
    (value) => ({ ok: true, value }),
    (error) => ({ ok: false, error }),
  ),
  new Promise((resolve) => setTimeout(() => resolve({ ok: false }), ms)),
]);

let monthFormatter = null;
try {
  monthFormatter = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit' });
} catch {}

// The calendar month in São Paulo, 'YYYY-MM'. Falls back to UTC when the zone table is missing.
function saoMonth(ms) {
  if (monthFormatter) {
    try {
      const parts = monthFormatter.formatToParts(new Date(ms));
      const year = parts.find((p) => p.type === 'year')?.value;
      const month = parts.find((p) => p.type === 'month')?.value;
      if (year && month) return `${year}-${month}`;
    } catch {}
  }
  const d = new Date(ms);
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

// The calendar day in São Paulo, 'YYYY-MM-DD'.
const dayFormatter = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' });
const saoDay = (ms) => dayFormatter.format(new Date(ms));

// Uptime ticks of this process from /proc/self/stat, or null when the file is missing or unreadable.
function processTicks(text) {
  const close = text.lastIndexOf(')');
  if (close < 0) return null;
  const fields = text.slice(close + 1).trim().split(/\s+/); // fields[0] is the state; utime and stime follow
  const ticks = Number(fields[11]) + Number(fields[12]);
  return Number.isFinite(ticks) ? ticks : null;
}

function parseMeminfo(text) {
  let total = null;
  let available = null;
  for (const line of text.split('\n')) {
    const m = /^(\w+):\s*(\d+)\s*kB/.exec(line);
    if (!m) continue;
    if (m[1] === 'MemTotal') total = Number(m[2]) * 1024;
    if (m[1] === 'MemAvailable') available = Number(m[2]) * 1024;
  }
  return total !== null && available !== null ? { total, used: Math.max(0, total - available) } : null;
}

function parseNetDev(text) {
  const out = {};
  const lines = text.split('\n');
  for (const line of lines.slice(2)) { // two header lines
    const colon = line.indexOf(':');
    if (colon < 0) continue;
    const name = line.slice(0, colon).trim();
    if (!name || name === 'lo') continue;
    const fields = line.slice(colon + 1).trim().split(/\s+/);
    const rx = Number(fields[0]);
    const tx = Number(fields[8]);
    if (Number.isFinite(rx) && Number.isFinite(tx)) out[name] = { rx, tx };
  }
  return out;
}

export function createUsage({ dataDir, trafficLimitGB, game, alert, now, mono, fsp, readText } = {}) {
  const dir = dataDir ?? path.resolve(path.dirname(new URL(import.meta.url).pathname), '..', 'data');
  const fspImpl = fsp ?? fsPromises;
  const readTextImpl = readText ?? ((p) => fspImpl.readFile(p, 'utf8'));
  const nowImpl = typeof now === 'function' ? now : () => Date.now();
  const monoImpl = typeof mono === 'function' ? mono : () => performance.now();
  const limit = nonNegative(trafficLimitGB) && trafficLimitGB > 0
    ? Math.round(trafficLimitGB * 1_000_000_000) // one GB is 10^9 bytes
    : 2000 * 1_000_000_000;
  const tickRate = (() => {
    try { return os.constants?.sysconf?.('SC_CLK_TCK') || 100; } catch { return 100; }
  })();

  // ---- state ---------------------------------------------------------------
  let closed = false;
  let inFlight = null;
  let lastSampleMono = null;
  let lastHistoryMono = null;
  let traffic = { month: saoMonth(nowImpl()), bytes: 0 };
  let lastCounters = {}; // interface -> {rx, tx}, the last totals seen
  let history = []; // {at, players, cpu}, oldest first
  let cpuSamples = []; // {at: mono, ticks}, the last minute of this process
  let cpu = 0;
  let memory = { process: 0, used: 0, total: 0 };
  let disk = { used: 0, total: 0 };
  let cpuHighSince = null; // mono time when the cpu first stayed at or above 70 %
  let statfsCall = null; // the one pending statfs, or null: never a second one while it hangs
  let days = []; // {day, phones, addresses}: how many different ones played, oldest first; numbers only
  let today = null; // {day, key, phones, addresses}: sets of marks that tell whether one was counted already; never written down
  const alerted = new Map(); // warning text -> {last: mono time of the last alert}

  // ---- persistence -----------------------------------------------------------
  const savePath = path.join(dir, 'usage.json');
  const tmpPath = path.join(dir, `usage.json.tmp-${process.pid}`);

  async function persist() {
    try {
      await fspImpl.mkdir(dir, { recursive: true });
      const data = JSON.stringify({
        version: 1, month: traffic.month, bytes: traffic.bytes, lastCounters, history, days,
      });
      const handle = await fspImpl.open(tmpPath, 'w');
      try {
        await handle.writeFile(data);
        if (typeof handle.sync === 'function') await handle.sync();
      } finally {
        await handle.close();
      }
      await fspImpl.rename(tmpPath, savePath); // the last step: usage.json is always whole
    } catch (err) {
      console.error(`admin: não consegui salvar o uso: ${err?.message || err}`);
    }
  }

  const isCounter = (v) => isPlainObject(v) && nonNegative(v.rx) && nonNegative(v.tx);
  const isHistoryEntry = (v) => isPlainObject(v) && nonNegative(v.at) && nonNegative(v.players) && nonNegative(v.cpu);

  const isDay = (v) => isPlainObject(v) && typeof v.day === 'string' && DAY_RE.test(v.day) && nonNegative(v.phones) && nonNegative(v.addresses);

  // What happened to usage.json so far: 'pending' (the first read has not settled), 'missing' (no file yet),
  // 'ok' (read or damaged), 'unreadable' (an error but ENOENT: count in memory, retry, never overwrite it meanwhile).
  let loadState = 'pending';
  let loadCall = null; // the one readFile in flight, or null: never a second one while it hangs
  let readErrorLogged = false;
  let damagedLogged = false;
  let samplesRan = 0;
  let firstCounters = null; // the counters of this process's first sample, kept for a late load
  let lateMerged = false;

  function adoptSaved(text) {
    let parsed;
    try {
      parsed = JSON.parse(text);
      if (
        !isPlainObject(parsed) || parsed.version !== 1 || !MONTH_RE.test(parsed.month ?? '') ||
        !nonNegative(parsed.bytes) || !isPlainObject(parsed.lastCounters) ||
        !Array.isArray(parsed.history) || !parsed.history.every(isHistoryEntry)
      ) {
        throw new Error('formato inválido');
      }
    } catch (err) {
      loadState = 'ok'; // damaged: start again from zero, and the file may be overwritten
      if (!damagedLogged) {
        damagedLogged = true;
        console.error(`admin: o arquivo usage.json está estragado; comecei de novo do zero: ${err?.message || err}`);
      }
      return;
    }
    loadState = 'ok';
    // Files from before there were days have none. Whoever came before the file was read adds up.
    for (const saved of Array.isArray(parsed.days) ? parsed.days.filter(isDay) : []) {
      const count = countOf(saved.day);
      count.phones += saved.phones;
      count.addresses += saved.addresses;
    }
    const cutoff = nowImpl() - HISTORY_WINDOW_MS;
    const savedHistory = parsed.history.filter((entry) => entry.at >= cutoff);
    const savedCounters = Object.fromEntries(Object.entries(parsed.lastCounters).filter(([, v]) => isCounter(v)));
    if (firstCounters === null) {
      // loaded before any counters were read: saved counters, bytes and history are the start
      lastCounters = savedCounters;
      if (parsed.month === saoMonth(nowImpl())) traffic.bytes = parsed.bytes;
      history = savedHistory;
      if (history.length) lastHistoryMono = monoImpl();
      return;
    }
    // Loaded later: merge once, leave lastCounters alone. The saved bytes and the gap between the saved
    // counters and this process's first sample add up (same month only, with the reset rule).
    if (!lateMerged) {
      lateMerged = true;
      if (parsed.month === saoMonth(nowImpl())) {
        traffic.bytes += parsed.bytes;
        if (firstCounters) {
          for (const [name, saved] of Object.entries(savedCounters)) {
            const first = firstCounters[name];
            if (first) traffic.bytes += (first.rx >= saved.rx ? first.rx - saved.rx : first.rx)
              + (first.tx >= saved.tx ? first.tx - saved.tx : first.tx);
          }
        }
      }
    }
    const seen = new Set(history.map((entry) => entry.at));
    for (const entry of savedHistory) if (!seen.has(entry.at)) history.push(entry);
    history.sort((a, b) => a.at - b.at);
  }

  function attemptLoad() {
    if (loadCall) return loadCall; // one pending readFile at a time, however long it takes
    loadCall = (async () => {
      try {
        adoptSaved(await fspImpl.readFile(savePath, 'utf8')); // a late result is still used
      } catch (err) {
        if (err?.code === 'ENOENT') loadState = 'missing';
        else if (loadState !== 'unreadable') {
          loadState = 'unreadable';
          if (!readErrorLogged) {
            readErrorLogged = true;
            console.error('admin: não consegui ler o uso salvo; vou tentar de novo e não vou apagar o arquivo');
          }
        }
      } finally {
        loadCall = null;
      }
    })();
    return loadCall;
  }
  const firstLoad = attemptLoad(); // the first sample waits for this one, for at most 1 s

  // Writes usage.json by a temporary file and a rename, in the background. Never a second write while one
  // is pending, and never over a file that could not be read.
  let persistWork = null;
  function persistSoon() {
    if (persistWork || (loadState !== 'ok' && loadState !== 'missing')) return;
    persistWork = persist().finally(() => { persistWork = null; });
  }

  // ---- who came -----------------------------------------------------------------
  function countOf(day) {
    let count = days.find((entry) => entry.day === day);
    if (!count) {
      count = { day, phones: 0, addresses: 0 };
      days = [...days, count].sort((a, b) => (a.day < b.day ? -1 : 1)).slice(-KEEP_DAYS);
    }
    return count;
  }
  // Somebody got into a room. Only how many different ones there were is kept: what tells them apart is hashed with a key that is
  // forgotten, with the hashes, at the end of the day or of the server. So after a restart the same phone counts once more.
  function came(phone, address) {
    try {
      const day = saoDay(nowImpl());
      if (today?.day !== day) today = { day, key: randomBytes(32), phones: new Set(), addresses: new Set() };
      const count = countOf(day);
      for (const [kind, value] of [['phones', phone], ['addresses', address]]) {
        const mark = createHmac('sha256', today.key).update(String(value)).digest('base64');
        if (today[kind].has(mark) || today[kind].size >= MAX_A_DAY) continue;
        today[kind].add(mark);
        count[kind] += 1;
      }
    } catch {} // counting must not keep anybody from playing
  }

  // ---- sampling ---------------------------------------------------------------
  function safeStatus() {
    try {
      const status = game?.status?.();
      return isPlainObject(status) ? status : null;
    } catch {
      return null;
    }
  }

  async function doSample(t) {
    samplesRan += 1;
    if (loadState === 'pending' || loadState === 'unreadable') void attemptLoad(); // a later sample may find the file readable again

    // cpu: this process's ticks over the last minute, as a fraction of one core
    try {
      const ticks = processTicks(await readTextImpl('/proc/self/stat'));
      if (ticks !== null) {
        cpuSamples.push({ at: t, ticks });
        cpuSamples = cpuSamples.filter((s) => t - s.at <= CPU_WINDOW_MS);
        const first = cpuSamples[0];
        const last = cpuSamples[cpuSamples.length - 1];
        cpu = first && last !== first && last.at > first.at
          ? Math.min(1, Math.max(0, (last.ticks - first.ticks) / (((last.at - first.at) / 1000) * tickRate)))
          : 0;
      } else {
        cpuSamples = [];
        cpu = 0;
      }
    } catch {
      cpu = 0;
    }

    // memory: this process, then the machine (falling back to os when /proc is missing)
    try {
      const rss = process.memoryUsage()?.rss;
      if (nonNegative(rss)) memory.process = rss;
    } catch {}
    try {
      const mem = parseMeminfo(await readTextImpl('/proc/meminfo'));
      if (mem) memory = { ...memory, used: mem.used, total: mem.total };
      else throw new Error('meminfo');
    } catch {
      try {
        const total = os.totalmem();
        memory = { ...memory, total, used: Math.max(0, total - os.freemem()) };
      } catch {}
    }

    // disk: statfs, keeping the last good reading when it fails or hangs. One pending statfs at a time;
    // sampling waits at most 1 s, and a late result still updates the reading when it arrives.
    if (typeof fspImpl.statfs === 'function') {
      if (!statfsCall) {
        statfsCall = (async () => {
          try {
            const stats = await fspImpl.statfs(dir);
            const total = stats?.bsize * stats?.blocks;
            if (nonNegative(total) && total > 0) disk = { total, used: Math.max(0, stats.bsize * (stats.blocks - stats.bfree)) };
          } catch {} finally {
            statfsCall = null;
          }
        })();
      }
      await withTimeout(statfsCall, STATFS_TIMEOUT_MS);
    }

    // traffic: deltas of every interface but lo, summed over the São Paulo calendar month
    try {
      const counters = parseNetDev(await readTextImpl('/proc/net/dev'));
      if (firstCounters === null) firstCounters = counters; // kept for a load that arrives after this sample
      const month = saoMonth(nowImpl());
      if (month !== traffic.month) traffic = { month, bytes: 0 }; // a new month in São Paulo starts from zero
      for (const [name, current] of Object.entries(counters)) {
        const prev = lastCounters[name];
        if (prev) {
          // a counter lower than before means it restarted (a reboot); what it shows now is traffic since then
          traffic.bytes += (current.rx >= prev.rx ? current.rx - prev.rx : current.rx)
            + (current.tx >= prev.tx ? current.tx - prev.tx : current.tx);
        }
        lastCounters[name] = current;
      }
      // an interface that is no longer there is forgotten, so a later return starts from a baseline again
      for (const name of Object.keys(lastCounters)) if (!counters[name]) delete lastCounters[name];
    } catch {}

    if (today && today.day !== saoDay(nowImpl())) today = null; // yesterday's marks are forgotten also when nobody comes

    // history: one entry every 5 minutes, the last 24 h
    const status = safeStatus();
    const players = nonNegative(status?.players) ? status.players : 0;
    if (lastHistoryMono === null || t - lastHistoryMono >= HISTORY_MS) {
      history.push({ at: nowImpl(), players, cpu });
      history = history.filter((entry) => nowImpl() - entry.at <= HISTORY_WINDOW_MS);
      lastHistoryMono = t;
    }

    // the processor warning needs 5 minutes at or above 70 %
    cpuHighSince = cpu >= WARN_RATIO ? (cpuHighSince ?? t) : null;

    fireAlerts(currentWarnings(t));
    persistSoon(); // in the background: a disk call that hangs must not stop sampling
  }

  function sample() {
    if (closed) return Promise.resolve();
    if (inFlight) return inFlight;
    inFlight = (async () => {
      try {
        // The first sample waits for the first load, for at most 1 s; a slower load merges afterwards.
        if (samplesRan === 0 && firstLoad) await withTimeout(firstLoad, LOAD_TIMEOUT_MS);
        if (!closed) await doSample(monoImpl());
      } catch {
        // a sample never throws into the game
      } finally {
        lastSampleMono = monoImpl();
        inFlight = null;
      }
    })();
    return inFlight;
  }

  // ---- warnings and alerts -----------------------------------------------------
  function currentWarnings(t = monoImpl()) {
    const out = [];
    const status = safeStatus();
    if (status) {
      if (nonNegative(status.players) && nonNegative(status.maxPlayers) && status.maxPlayers > 0
        && status.players / status.maxPlayers >= WARN_RATIO) out.push('Muitas pessoas jogando agora.');
      if (nonNegative(status.rooms) && nonNegative(status.maxRooms) && status.maxRooms > 0
        && status.rooms / status.maxRooms >= WARN_RATIO) out.push('Quase não há salas livres.');
    }
    if (cpuHighSince !== null && cpu >= WARN_RATIO && t - cpuHighSince >= CPU_WARN_MS) {
      out.push('O processador está muito ocupado.');
    }
    if (memory.total > 0 && memory.used / memory.total >= WARN_RATIO) out.push('A memória está quase cheia.');
    if (disk.total > 0 && disk.used / disk.total >= WARN_RATIO) out.push('O disco está quase cheio.');
    if (traffic.bytes / limit >= WARN_RATIO) out.push('O tráfego do mês está perto do limite.');
    return out;
  }

  function fireAlerts(warnings) {
    if (typeof alert !== 'function') return;
    const t = monoImpl();
    // At most one alert per kind of warning in 6 h, whether or not it cleared in between: the entry is
    // kept even while the warning is gone, so a value hovering around 70 % does not alert every sample.
    for (const text of warnings) {
      const prev = alerted.get(text);
      if (!prev || t - prev.last >= ALERT_REPEAT_MS) {
        alerted.set(text, { last: t });
        try {
          const result = alert(text);
          if (result && typeof result.catch === 'function') result.catch(() => {});
        } catch {} // a warning that fails to go out must not disturb anything
      }
    }
  }

  // ---- public ------------------------------------------------------------------
  function read() {
    // A reading requested after a whole sample interval takes a fresh one; the values returned are the last
    // ones, and the fresh sample arrives in the background.
    if (!closed && (lastSampleMono === null || monoImpl() - lastSampleMono >= SAMPLE_MS)) void sample();
    return {
      cpu,
      memory: { ...memory },
      disk: { ...disk },
      traffic: { month: traffic.month, bytes: traffic.bytes, limit },
      warnings: currentWarnings(),
      history: history.map((entry) => ({ ...entry })),
      today: saoDay(nowImpl()),
      days: days.map((entry) => ({ ...entry })),
    };
  }

  // One close, however many times it is asked: the same promise every time, and it ends within 2 s
  // whatever a disk call does.
  let closePromise = null;
  function close() {
    if (!closePromise) {
      closePromise = (async () => {
        closed = true;
        clearInterval(timer);
        if (inFlight) await withTimeout(inFlight, CLOSE_WAIT_MS);
        persistSoon();
        if (persistWork) await withTimeout(persistWork, CLOSE_WAIT_MS);
      })();
    }
    return closePromise;
  }

  const timer = setInterval(() => { void sample(); }, SAMPLE_MS);
  if (typeof timer.unref === 'function') timer.unref();
  void sample(); // firstLoad is already running and the first sample waits for it

  return { read, came, close };
}

export default createUsage;

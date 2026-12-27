// Usage readings for the owner's page: how much of one core this process uses, memory, disk, traffic this month,
// and warnings when something passes 70 %. Failures here never disturb the game: every read is guarded.
import fsPromises from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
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

const isPlainObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const isFiniteNumber = (v) => typeof v === 'number' && Number.isFinite(v);
const nonNegative = (v) => isFiniteNumber(v) && v >= 0;

// Runs a promise, or gives up after ms. A rejection is reported, never thrown, and a promise that settles
// after the timeout is ignored by the caller.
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
  const alerted = new Map(); // warning text -> {last: mono time of the last alert}

  // ---- persistence -----------------------------------------------------------
  const savePath = path.join(dir, 'usage.json');
  const tmpPath = path.join(dir, `usage.json.tmp-${process.pid}`);

  async function persist() {
    try {
      await fspImpl.mkdir(dir, { recursive: true });
      const data = JSON.stringify({
        version: 1, month: traffic.month, bytes: traffic.bytes, lastCounters, history,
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

  // What happened to usage.json so far: 'pending' (first try), 'missing' (no file yet), 'ok' (read or damaged),
  // 'unreadable' (an error but ENOENT, or a hang: count in memory, retry, never overwrite it meanwhile).
  let loadState = 'pending';
  let loadAttempt = null; // the one attempt in flight, or null
  let loadLogged = false;
  let samplesRan = 0;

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
      if (!loadLogged) {
        loadLogged = true;
        console.error(`admin: o arquivo usage.json está estragado; comecei de novo do zero: ${err?.message || err}`);
      }
      return;
    }
    loadState = 'ok';
    const cutoff = nowImpl() - HISTORY_WINDOW_MS;
    const savedHistory = parsed.history.filter((entry) => entry.at >= cutoff);
    if (parsed.month === saoMonth(nowImpl())) traffic.bytes += parsed.bytes; // what was counted meanwhile adds up
    if (samplesRan === 0) {
      lastCounters = Object.fromEntries(Object.entries(parsed.lastCounters).filter(([, v]) => isCounter(v)));
      history = savedHistory;
      if (history.length) lastHistoryMono = monoImpl();
    } else {
      // the counters and the history seen since are newer; only what is missing is taken from the file
      const seen = new Set(history.map((entry) => entry.at));
      for (const entry of savedHistory) if (!seen.has(entry.at)) history.push(entry);
      history.sort((a, b) => a.at - b.at);
    }
  }

  function attemptLoad() {
    if (loadAttempt) return loadAttempt;
    loadAttempt = (async () => {
      const result = await withTimeout(fspImpl.readFile(savePath, 'utf8'), LOAD_TIMEOUT_MS);
      if (result.ok) adoptSaved(result.value);
      else if (result.error?.code === 'ENOENT') loadState = 'missing';
      else if (loadState !== 'unreadable') {
        loadState = 'unreadable';
        if (!loadLogged) {
          loadLogged = true;
          console.error('admin: não consegui ler o uso salvo; vou tentar de novo e não vou apagar o arquivo');
        }
      }
    })().finally(() => { loadAttempt = null; });
    return loadAttempt;
  }

  // Writes usage.json by a temporary file and a rename, in the background. Never a second write while one
  // is pending, and never over a file that could not be read.
  let persistWork = null;
  function persistSoon() {
    if (persistWork || (loadState !== 'ok' && loadState !== 'missing')) return;
    persistWork = persist().finally(() => { persistWork = null; });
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
    if (loadState === 'unreadable') void attemptLoad(); // a later sample may find the file readable again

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

    // disk: statfs, keeping the last good reading when it fails or hangs
    try {
      if (typeof fspImpl.statfs === 'function') {
        const result = await withTimeout(fspImpl.statfs(dir), STATFS_TIMEOUT_MS);
        const stats = result.ok ? result.value : null;
        const total = stats?.bsize * stats?.blocks;
        if (nonNegative(total) && total > 0) disk = { total, used: Math.max(0, stats.bsize * (stats.blocks - stats.bfree)) };
      }
    } catch {}

    // traffic: deltas of every interface but lo, summed over the São Paulo calendar month
    try {
      const counters = parseNetDev(await readTextImpl('/proc/net/dev'));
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
  void attemptLoad();
  void sample();

  return { read, close };
}

export default createUsage;

// One room: a spring of its own with its state, save files, simulation loop and players. It knows nothing about
// other rooms, codes or HTTP; rooms.js keeps the list, app.js the sockets.
import path from 'node:path';
import { WebSocket } from '../vendor/ws/wrapper.mjs';
import { MAX_PLAYERS, PLACES, EMOTES, placeOf } from '../shared/config.js';
import { changes } from '../shared/patch.js';
import { readPatiently, fsyncDir } from './files.js';

const STEP_DT = 1 / 24;
const MAX_CATCHUP = 5;
const MAX_BUFFERED_AMOUNT = 64 * 1024;
const SAVE_INTERVAL_MS = 10_000;
const PLACED = new Set(['move', 'buy', 'drop']); // messages meant for one place

export function isPlainObject(v) {
  return v !== null && typeof v === 'object' && !Array.isArray(v);
}
export function isFiniteNumber(v) {
  return typeof v === 'number' && Number.isFinite(v);
}
// What a save file has to be before anything in it is believed.
export function isSave(v) {
  return isPlainObject(v) && v.version === 1 && isFiniteNumber(v.savedAt) && isPlainObject(v.state);
}
const HOME = 'spring';
// Which of the PLACES `v` names, or null; nothing said: spring.
export const roomPlace = (v = HOME) => (typeof v === 'string' && Object.hasOwn(PLACES, v) ? v : null);
// How room.json says it: spring is not mentioned.
export const beginsAt = (place) => (place && place !== HOME ? { place } : {});
export function sendJson(socket, obj) {
  try {
    if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify(obj));
  } catch {}
}
const sleepReal = (ms) => new Promise((r) => setTimeout(r, ms));

// info: {id, name, code, madeAt, place: where it begins, left out: spring; layouts: how the places stand there, left out in rooms from before there were any}; dataDir: this room's own folder; fresh: a room just being made, nothing to load yet;
// left: what the simulation remembers of people who left, where it outlives this state;
// mustLoad: without a save or backup that can be used, fail and touch nothing instead of starting anew.
export async function createRoom({ info, dataDir, fresh = false, mustLoad = false, left = null, sim, now, mono, fsp, log }) {
  const savePath = path.join(dataDir, 'save.json');
  const bakPath = path.join(dataDir, 'save.bak.json');

  async function uniqueCorruptPath() {
    const stamp = now();
    let candidate = path.join(dataDir, `save.corrupt-${stamp}.json`);
    let n = 1;
    while (true) {
      try {
        await fsp.access(candidate);
        n += 1;
        candidate = path.join(dataDir, `save.corrupt-${stamp}-${n}.json`);
      } catch {
        return candidate;
      }
    }
  }

  async function readSaveFile(file) {
    let text;
    try {
      text = await readPatiently(() => fsp.readFile(file, 'utf8'));
    } catch (err) {
      throw saveUnreadableError(file, err);
    }
    if (text === null) return { status: 'missing' };
    let parsed;
    try {
      parsed = JSON.parse(text);
    } catch {
      return { status: 'corrupt' };
    }
    if (!isSave(parsed)) return { status: 'corrupt' };
    return { status: 'ok', envelope: parsed };
  }

  function saveUnusableError(file) {
    const err = new Error(
      `${path.basename(file)} está estragado e não consegui guardar uma cópia dele; ` +
      'não mexi em nenhum arquivo salvo',
    );
    err.code = 'SAVE_UNUSABLE';
    return err;
  }

  function saveDamagedError() {
    const err = new Error('nem o progresso salvo nem a cópia de segurança servem; não mexi em nenhum arquivo salvo');
    err.code = 'SAVE_DAMAGED';
    return err;
  }

  // Not being able to read a file says nothing about what is in it.
  function saveUnreadableError(file, cause) {
    const err = new Error(
      `${path.basename(file)} existe, mas não consegui ler ` +
      `(${cause?.message || cause}); não mexi em nenhum arquivo salvo. Tente de novo ou confira o disco e as permissões do arquivo`,
    );
    err.code = 'SAVE_UNREADABLE';
    return err;
  }

  // Set an unusable file aside. Returns true only if it is safely set aside:
  // renamed away, or copied away and the original removed, or copied away
  // and writing over the original is still possible. Returns false when
  // neither move nor copy (with a writable original) is possible.
  async function moveAside(file) {
    const dest = await uniqueCorruptPath();
    try {
      await fsp.rename(file, dest);
      log('load', `guardei o arquivo estragado ${path.basename(file)} como ${path.basename(dest)}`, { force: true });
      return true;
    } catch {}
    try {
      await fsp.copyFile(file, dest);
    } catch (err) {
      log('load', `não consegui guardar o arquivo estragado ${path.basename(file)}: ${err?.message || err}`, { force: true });
      return false;
    }
    log('load', `copiei o arquivo estragado ${path.basename(file)} para ${path.basename(dest)}`, { force: true });
    try {
      await fsp.unlink(file);
      return true;
    } catch {}
    // Copied but not removable: only counts as set aside if writing over
    // the original is still possible (probe with 'r+', no truncation).
    try {
      const handle = await fsp.open(file, 'r+');
      try { await handle.close(); } catch {}
      log('load', `copiei ${path.basename(file)}, mas não consegui apagar o original; dá para gravar por cima`, { force: true });
      return true;
    } catch {
      try { await fsp.unlink(dest); } catch {} // leave all files untouched
      log('load', `copiei ${path.basename(file)}, mas não consigo apagar o original nem gravar por cima`, { force: true });
      return false;
    }
  }

  // ---- State ---------------------------------------------------------------
  let S = null;
  let emptySince = null; // ms epoch when nobody was connected, if known
  let playedAt = null; // ms epoch of the last markPlayed(); null, and not in the file, where nobody uses it
  const players = new Map();

  async function load() {
    let envelope = null;
    try {
      await fsp.mkdir(dataDir, { recursive: true });
    } catch (err) {
      log('save', `não consegui criar a pasta do progresso: ${err?.message || err}`);
    }

    // Read first and touch nothing: when a file cannot be read now, all of them must still be there next time.
    const unusable = [];
    for (const file of [savePath, bakPath]) {
      const res = await readSaveFile(file);
      if (res.status === 'missing') continue;
      if (res.status === 'ok') {
        try {
          S = sim.createState(res.envelope.state, info.place, info.layouts);
          envelope = res.envelope;
          const { places } = envelope.state;
          if (places !== undefined && !(isPlainObject(places) && Object.values(places).every(isPlainObject))) log('load', `uma parte de ${path.basename(file)} está estragada: o progresso de outra estação se perdeu`, { force: true });
          if (file === bakPath) log('load', 'usando a cópia de segurança (save.bak.json)', { force: true });
          break;
        } catch (err) {
          S = null;
          log('load', `não consegui abrir o progresso de ${path.basename(file)}: ${err?.message || err}`, { force: true });
        }
      }
      log('load', `${path.basename(file)} está estragado`, { force: true });
      unusable.push(file);
    }
    if (!S && mustLoad) throw saveDamagedError();
    for (const file of unusable) if (!(await moveAside(file))) throw saveUnusableError(file);

    // Remove stale temp files left by an interrupted write.
    try {
      const entries = await fsp.readdir(dataDir);
      for (const entry of entries) {
        if (typeof entry === 'string' && entry.startsWith('save.json.tmp-')) {
          try { await fsp.unlink(path.join(dataDir, entry)); } catch {}
        }
      }
    } catch {}

    if (!S) {
      log('load', 'nenhum progresso salvo; começando um jogo novo', { force: true });
      S = sim.createState(undefined, info.place, info.layouts);
    }
    if (envelope) {
      // A null/invalid/missing emptySince means "unknown": fall back to
      // savedAt, so a crash or shutdown while someone was playing does
      // not erase the absence that follows it.
      emptySince = isFiniteNumber(envelope.emptySince)
        ? envelope.emptySince
        : (isFiniteNumber(envelope.savedAt) ? envelope.savedAt : null);
      if (isFiniteNumber(envelope.playedAt)) playedAt = envelope.playedAt;
    }
  }

  // ---- Save queue (writes never overlap) ----------------------------------
  let dirty = false;
  let stateVersion = 0;
  let saveCounter = 0;
  let saveInFlight = null;
  let savePending = false;
  let saveRetry = false;
  let shuttingDown = false;
  let sealed = false; // being deleted: its folder must not be written to, or even made again

  function markDirty() {
    dirty = true;
    stateVersion += 1;
  }

  async function writeSaveOnce() {
    if (typeof sim.serialize !== 'function') {
      throw new Error('sim.serialize is required to save');
    }
    const versionAtStart = stateVersion;
    const state = sim.serialize(S);
    const envelopeOut = {
      version: 1,
      savedAt: now(),
      emptySince: players.size > 0 ? null : (isFiniteNumber(emptySince) ? emptySince : null),
      ...(playedAt === null ? {} : { playedAt }),
      state,
    };
    const data = JSON.stringify(envelopeOut);
    await fsp.mkdir(dataDir, { recursive: true });
    const tmpPath = path.join(dataDir, `save.json.tmp-${process.pid}-${++saveCounter}`);
    let handle = null;
    try {
      handle = await fsp.open(tmpPath, 'w');
      await handle.writeFile(data);
      await handle.sync();
      await handle.close();
      handle = null;
      // Make the backup first (hard link, falling back to copy) so the
      // last good save.json stays in place until the rename below.
      try {
        await fsp.stat(savePath);
        try { await fsp.unlink(bakPath); } catch (e) { if (e?.code !== 'ENOENT') throw e; }
        try { await fsp.link(savePath, bakPath); }
        catch { await fsp.copyFile(savePath, bakPath); }
      } catch (err) {
        if (err?.code !== 'ENOENT') log('save-backup', `não consegui fazer a cópia de segurança: ${err?.message || err}`);
      }
      await fsp.rename(tmpPath, savePath);
      await fsyncDir(fsp, dataDir, log);
      if (stateVersion === versionAtStart) dirty = false;
      else dirty = true;
      return true;
    } catch (err) {
      if (handle) { try { await handle.close(); } catch {} }
      try { await fsp.unlink(tmpPath); } catch {}
      throw err;
    }
  }

  async function runSaveChain() {
    let lastOk = true;
    try {
      while (true) {
        savePending = false;
        const retry = saveRetry;
        let ok = false;
        if (retry) {
          for (let attempt = 1; attempt <= 3; attempt++) {
            try {
              await writeSaveOnce();
              ok = true;
              break;
            } catch (err) {
              log('save', `não consegui salvar (tentativa ${attempt} de 3): ${err?.message || err}`);
              dirty = true;
              if (attempt < 3) await sleepReal(50);
            }
          }
        } else {
          try {
            await writeSaveOnce();
            ok = true;
          } catch (err) {
            log('save', `não consegui salvar: ${err?.message || err}`);
            dirty = true;
          }
        }
        lastOk = ok;
        if (!savePending) break;
        // A save was requested while this one ran: do another round
        // instead of dropping it.
      }
    } catch (err) {
      log('save', `não consegui salvar: ${err?.message || err}`);
      dirty = true;
      lastOk = false;
    } finally {
      saveInFlight = null;
    }
    return lastOk;
  }

  function requestSave(opts = {}) {
    if (opts.shutdown) saveRetry = true;
    if (sealed) return saveInFlight ?? Promise.resolve(true);
    if (!saveInFlight && !dirty) return Promise.resolve(true);
    if (saveInFlight) {
      savePending = true;
      return saveInFlight;
    }
    saveInFlight = runSaveChain();
    return saveInFlight;
  }

  // Waits for what is being written, then writes what is still unsaved. Resolves to whether everything is on disk.
  async function save() {
    if (saveInFlight) await saveInFlight;
    return requestSave();
  }

  // Writes down that somebody is about to play, before he does. emptySince stays: a crash now must not cost the coins of the
  // time away, which only join() gives out. Resolves to whether it is on disk.
  function markPlayed() {
    playedAt = now();
    markDirty();
    return save();
  }

  // ---- Pending events / helpers -------------------------------------------
  const pendingEvents = [];
  function collectEvents(ret) {
    if (Array.isArray(ret)) {
      for (const ev of ret) if (isPlainObject(ev)) pendingEvents.push(ev);
    }
  }
  function eventsIncludeSaveTrigger(events) {
    return events.some((ev) => ev && (ev.e === 'unlock' || ev.e === 'upgrade' || ev.e === 'arrive'));
  }
  function tryView() {
    try {
      if (typeof sim.view !== 'function') throw new Error('sim.view is not a function');
      return { ok: true, view: sim.view(S) };
    } catch (err) {
      log('sim-view', `erro ao mostrar o jogo: ${err?.message || err}`);
      return { ok: false };
    }
  }

  function broadcastSnap() {
    if (players.size === 0) return;
    const viewed = tryView();
    if (!viewed.ok) return; // skip this snapshot; keep pendingEvents for the next one
    const { view } = viewed;
    const ev = pendingEvents.splice(0, pendingEvents.length);
    // Players who were told the same last time hear the same now: put into text once.
    const parts = new Map(); // the view they have, or null for all of it -> the text
    const evText = JSON.stringify(ev);
    const partFor = (known) => {
      let part = parts.get(known);
      if (part === undefined) {
        part = known ? `"D":${JSON.stringify(changes(known, view) ?? {})}` : `"S":${JSON.stringify(view)}`;
        parts.set(known, part);
      }
      return part;
    };
    for (const entry of players.values()) {
      if (entry.socket.readyState !== WebSocket.OPEN) continue;
      const late = entry.pending.length > 0;
      const eventsForSocket = late ? [...entry.pending, ...ev] : ev;
      if (entry.socket.bufferedAmount > MAX_BUFFERED_AMOUNT) {
        // Slow client: keep its events (newest win, at most 200) for its next snapshot.
        entry.pending = eventsForSocket.slice(-200);
        continue;
      }
      try {
        entry.socket.send(`{"t":"snap",${partFor(entry.known)},"ev":${late ? JSON.stringify(eventsForSocket) : evText}}`);
        entry.pending = [];
        if (entry.known) entry.known = view;
      } catch {}
    }
  }

  // ---- Simulation loop (monotonic clock; one snapshot per 2 steps) ---------
  let loopTimer = null;
  let lastTickMono = null;
  let accumulator = 0;
  let stepsSinceSnap = 0;
  let lastPeriodicSaveMono = 0;

  function tick() {
    try {
      if (shuttingDown) return;
      const monoNow = mono();
      if (lastTickMono === null) lastTickMono = monoNow;
      let elapsed = (monoNow - lastTickMono) / 1000;
      lastTickMono = monoNow;
      if (!Number.isFinite(elapsed) || elapsed < 0) elapsed = 0;
      if (elapsed > 1) elapsed = 1;
      accumulator += elapsed;

      let steps = 0;
      let needSave = false;
      while (accumulator >= STEP_DT && steps < MAX_CATCHUP) {
        let evs = [];
        // The next step arrives somewhere else: tell what happened here while there is still a state it fits to.
        if (S.trip?.left === 0 && pendingEvents.length) broadcastSnap();
        try {
          const ret = typeof sim.step === 'function' ? sim.step(S, STEP_DT) : [];
          if (Array.isArray(ret)) evs = ret;
        } catch (err) {
          log('sim-step', `erro no jogo: ${err?.message || err}`);
          evs = [];
        }
        // Whoever was too slow for that hears nothing of the place that was left.
        const arrival = evs.findIndex((ev) => ev?.e === 'arrive');
        if (arrival >= 0) {
          evs = evs.slice(arrival); // messages may have come in after the last snapshot there
          pendingEvents.length = 0;
          for (const entry of players.values()) entry.pending = [];
        }
        for (const ev of evs) if (isPlainObject(ev)) pendingEvents.push(ev);
        if (evs.length && eventsIncludeSaveTrigger(evs)) needSave = true;
        markDirty();
        accumulator -= STEP_DT;
        steps += 1;
        stepsSinceSnap += 1;
        if (stepsSinceSnap >= 2) {
          stepsSinceSnap = 0;
          broadcastSnap();
        }
      }
      if (steps >= MAX_CATCHUP && accumulator >= STEP_DT) accumulator = 0;
      if (needSave) void requestSave();
      if (players.size > 0 && dirty && monoNow - lastPeriodicSaveMono >= SAVE_INTERVAL_MS) {
        lastPeriodicSaveMono = monoNow;
        void requestSave();
      }
    } catch (err) {
      log('sim-step', `erro no jogo: ${err?.message || err}`);
    }
  }

  function startLoop() {
    if (loopTimer || shuttingDown || players.size === 0) return;
    lastTickMono = mono();
    accumulator = 0;
    stepsSinceSnap = 0;
    lastPeriodicSaveMono = mono();
    loopTimer = setInterval(tick, 20);
  }
  function stopLoop() {
    if (loopTimer) {
      clearInterval(loopTimer);
      loopTimer = null;
    }
  }

  // ---- Players -------------------------------------------------------------
  // Takes a checked player in. `patches`: its page understands snapshots that only tell what changed. Returns {S, away} for the welcome, or {error}: 'full', 'bad' or 'view'.
  function join(socket, { id: pid, name, color, look, patches = false }) {
    const existing = players.get(pid);
    const isReconnect = Boolean(existing);
    if (!isReconnect && players.size >= MAX_PLAYERS) return { error: 'full' };

    let away = 0;
    const previousEmptySince = emptySince;
    if (players.size === 0 && emptySince != null) {
      const seconds = (now() - emptySince) / 1000;
      if (seconds >= 60) {
        try {
          const calc = typeof sim.awayCoins === 'function' ? sim.awayCoins(S, seconds) : 0;
          if (isFiniteNumber(calc) && calc > 0) {
            away = Math.floor(calc);
            if (away > 0) {
              S.wallet = (isFiniteNumber(S.wallet) ? S.wallet : 0) + away;
              S.earned = (isFiniteNumber(S.earned) ? S.earned : 0) + away;
              markDirty();
            }
          }
        } catch {}
      }
      emptySince = null;
      if (away > 0) void requestSave(); // persist consumed coins at once
    }

    if (isReconnect && existing.socket !== socket) {
      const old = existing.socket;
      old._playerId = null;
      try { old.close(1000, 'replaced'); } catch {}
    }

    if (!isReconnect) {
      try {
        const ret = sim.addPlayer(S, { id: pid, name, color, look });
        collectEvents(ret);
      } catch {
        return { error: 'bad' };
      }
      markDirty();
    } else {
      try {
        const p = S && S.players && typeof S.players === 'object' ? S.players[pid] : null;
        if (p && typeof p === 'object') {
          p.name = name;
          p.color = color;
          sim.wear?.(S, pid, look);
          // The word that they stopped may have got lost with the old connection; whoever walks says so again at once.
          sim.movePlayer(S, pid, { x: p.x, z: p.z, ry: p.ry, moving: false });
        }
      } catch {}
    }

    const entry = { socket, pending: [], known: null }; // known: the view its page has, when it gets changes only
    players.set(pid, entry);
    socket._playerId = pid;
    startLoop();
    const viewed = tryView();
    if (!viewed.ok) {
      // Undo the join so the client can retry cleanly on a fresh join.
      players.delete(pid);
      socket._playerId = null;
      if (away === 0) emptySince = previousEmptySince;
      if (players.size === 0 && emptySince === null) emptySince = now();
      try {
        const ret = typeof sim.removePlayer === 'function' ? sim.removePlayer(S, pid) : undefined;
        collectEvents(ret);
      } catch {}
      if (players.size === 0) stopLoop();
      return { error: 'view' };
    }
    if (patches) entry.known = viewed.view; // the welcome brings it there
    return { S: viewed.view, away };
  }

  function removePlayer(pid) {
    players.delete(pid);
    try {
      const ret = typeof sim.removePlayer === 'function' ? sim.removePlayer(S, pid) : undefined;
      collectEvents(ret);
    } catch {}
    markDirty();
    if (players.size === 0) {
      stopLoop();
      emptySince = now();
      void requestSave();
    }
  }

  // The socket of a player closed. While shutting down the last save is already on its way: nothing may change any more.
  function leave(socket, pid) {
    if (shuttingDown || players.get(pid)?.socket !== socket) return;
    removePlayer(pid);
  }

  // The same player went on in another room.
  function replace(pid) {
    const entry = players.get(pid);
    if (!entry || shuttingDown) return;
    entry.socket._playerId = null;
    try { entry.socket.close(1000, 'replaced'); } catch {}
    removePlayer(pid);
  }

  // A message of a player inside. Returns false when it is malformed.
  function message(pid, msg) {
    if (PLACED.has(msg.t)) {
      const { in: meantFor = HOME } = msg;
      if (typeof meantFor !== 'string') return false;
      if (meantFor !== (S.place ?? HOME)) return true; // sent before the phone knew that the room had moved on
    }
    switch (msg.t) {
      case 'move': {
        if (!isFiniteNumber(msg.x) || !isFiniteNumber(msg.z) || !isFiniteNumber(msg.ry) || typeof msg.moving !== 'boolean') return false;
        let ok = true;
        try {
          collectEvents(sim.movePlayer(S, pid, { x: msg.x, z: msg.z, ry: msg.ry, moving: msg.moving }));
        } catch { ok = false; }
        markDirty();
        return ok;
      }
      case 'buy': {
        if (typeof msg.id !== 'string' || !Object.hasOwn(placeOf(S).upgrades, msg.id)) return false;
        try {
          const ret = sim.buyUpgrade(S, msg.id);
          collectEvents(ret);
          if (ret !== false) markDirty();
        } catch { return false; }
        return true;
      }
      case 'drop': {
        let ok = true;
        try { collectEvents(sim.dropCarry(S, pid)); } catch { ok = false; }
        markDirty();
        return ok;
      }
      case 'travel': {
        if (typeof msg.to !== 'string' || !Object.hasOwn(PLACES, msg.to)) return false;
        try { sim.startTrip(S, pid, msg.to); } catch { return false; }
        return true;
      }
      case 'stay': {
        try { sim.stopTrip(S, pid); } catch { return false; }
        return true;
      }
      case 'emote': {
        if (typeof msg.k !== 'string' || !EMOTES.includes(msg.k)) return false;
        try { collectEvents(sim.emote(S, pid, msg.k)); } catch { return false; }
        return true;
      }
      case 'got': {
        if (!Array.isArray(msg.n) || msg.n.length > 100 || !msg.n.every((n) => typeof n === 'string')) return false;
        try { sim.gotShells(S, pid, msg.n); } catch { return false; }
        return true;
      }
      case 'wear': {
        if (!isPlainObject(msg.look)) return false;
        try { collectEvents(sim.wear(S, pid, msg.look)); } catch { return false; }
        return true;
      }
      default: return false;
    }
  }

  // ---- The end: of the server, or of this room -------------------------------
  // Stops the game at once, then saves what is unsaved. Resolves to whether everything is on disk.
  async function shutdown() {
    shuttingDown = true;
    stopLoop();
    if (dirty || saveInFlight) return requestSave({ shutdown: true });
    return true;
  }

  // Before the folder of an empty room is moved away: last progress goes along, then nothing writes there any more.
  // Returns false, with everything as it was, when that progress could not be saved.
  async function seal() {
    if (!(await requestSave())) return false;
    sealed = true;
    return true;
  }
  function unseal() { sealed = false; }

  if (fresh) S = sim.createState(undefined, info.place, info.layouts);
  else await load();

  if (left) S._left = left;

  return {
    ...info,
    dataDir,
    get place() { return roomPlace(S.place) ?? HOME; }, // where it is now
    get playerCount() { return players.size; },
    get saved() { return !dirty && !saveInFlight; },
    join, leave, replace, message, save, markPlayed, shutdown, seal, unseal,
  };
}

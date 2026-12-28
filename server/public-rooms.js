// The rooms of the public server (docs/PUBLIC.md). Each has a small entry; its state is in memory only while somebody plays or
// it could not be saved yet. An id is a room's secret: only join() and find() take one, and nothing but make() and the welcome of who
// came with it gives one away. An open room is listed under a key that is thrown away when it is locked; who comes in with the key is a
// visitor: gets no id, and has to leave when the room is locked.
import path from 'node:path';
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { WebSocket } from '../vendor/ws/wrapper.mjs';
import { MAX_PLAYERS, newLayouts } from '../shared/config.js';
import { beginsAt, createRoom, isFiniteNumber, isSave, roomPlace, sendJson } from './room.js';
import { createRoomFolders } from './rooms.js';
import { readPatiently } from './files.js';
import { turnAway } from './app.js';

const HOUR = 60 * 60_000;
const DAY = 24 * HOUR;
const KEEP_PLAYED_MS = 30 * DAY;
const KEEP_UNPLAYED_MS = DAY;
const KEEP_DELETED_MS = 7 * DAY;
const MARK_WITHIN_MS = 2_000;
const READERS = 64; // files read at the same time at the start
const OPEN_GRACE_MS = 60_000; // an open room everybody left stays open that long: a phone may only have lost its connection
const MAX_LISTED = 50;
const ID_LENGTH = 16;
const ID_IN_TEXT_RE = /(?<![a-z0-9])[a-z0-9]{16}(?![a-z0-9])/g;
const DELETED_RE = /^[a-z0-9]{16}-(\d{1,15})$/;

// What the owner and the log see of an id. Shorter than an id, so that it is never taken for one.
const refOf = (id) => createHash('sha256').update(id).digest('hex').slice(0, 12);
// What a visitor's phone knows a room by. It opens nothing, and is no ref either.
const visitIdOf = (id) => `v${createHash('sha256').update(`visit:${id}`).digest('hex').slice(0, 20)}`;
// Who made a room: only somebody who brings the same secret player id can be recognised, nobody can be read out of it.
const ownerHash = (salt, playerId) => createHash('sha256').update(`${salt}:${playerId}`).digest();
function ownerOf(playerId) {
  const salt = randomBytes(8).toString('hex');
  return `${salt}:${ownerHash(salt, playerId).toString('hex')}`;
}
function isOwner({ owner }, playerId) {
  if (!owner || typeof playerId !== 'string') return false;
  const [salt, hash] = owner.split(':');
  return timingSafeEqual(Buffer.from(hash, 'hex'), ownerHash(salt, playerId));
}
// Errors of the file system name whole paths.
export const withoutIds = (text) => text.replace(ID_IN_TEXT_RE, refOf);

// createLog(ref | null) -> log(kind, message, opts); what it logs must go through withoutIds().
export async function createPublicRooms({
  dataDir, sim, now, mono, fsp, createLog, maxRooms, maxOnline, openRooms = false, openGraceMs = OPEN_GRACE_MS, tidyEveryMs = HOUR, retrySaveMs = 10_000,
}) {
  const log = createLog(null);
  const folders = createRoomFolders({ dataDir, idLength: ID_LENGTH, now, fsp, log });
  // id -> {id, ref, name, madeAt, lastPlayedAt: ms | null (never) | undefined (cannot be read),
  //   place: where it is, as last known on disk (while in memory its state knows better),
  //   room: its state while in memory, onDiskAt: what lastPlayedAt would be after a crash, as far as known (set while in memory),
  //   owner: who made it, hashed, or undefined; open: null (locked) | {key, emptyAt: since when nobody is inside, or null},
  //   opening, marking, deletion: promises while under way}
  const rooms = new Map();
  const refs = new Map(); // ref -> the same entries
  const openKeys = new Map(); // key -> the entries that are open
  const seats = new Map(); // player id -> {entry, socket, turn, visitor, owner}: everybody who plays, each in one room
  const unsaved = new Set(); // entries nobody needs any more whose last save failed
  const underWay = new Set(); // promises of every making, removing and erasing until its last write
  let making = 0;
  let turns = 0;
  let tidying = null;
  let shuttingDown = false;
  const timers = [];

  function add({ id, name, madeAt, owner, place: begins }, lastPlayedAt, place = null) {
    const entry = { id, ref: refOf(id), name, madeAt, owner, open: null, lastPlayedAt, place: place ?? roomPlace(begins), room: null, onDiskAt: null, opening: null, marking: null, deletion: null };
    rooms.set(id, entry);
    refs.set(entry.ref, entry);
  }
  // shutdown() waits for what is tracked.
  function track(work) {
    underWay.add(work);
    const done = () => underWay.delete(work);
    work.then(done, done);
    return work;
  }

  // ---- The start -----------------------------------------------------------
  // Every room is saved as soon as somebody comes in, so its save files tell whether and when it was played: the newest time
  // counts. One file that is there but no use makes the answer unknown, whatever the other says.
  // `place`: where the room is according to the one that would be loaded, null when none says.
  async function readLastPlayed(id) {
    let newest = null, place = null;
    try {
      for (const file of ['save.json', 'save.bak.json']) {
        const text = await readPatiently(() => fsp.readFile(path.join(folders.of(id), file), 'utf8'));
        if (text === null) continue;
        const save = JSON.parse(text);
        if (!isSave(save)) return { at: undefined, place };
        place ??= roomPlace(save.state.place) ?? roomPlace(); // as the simulation takes it
        const { savedAt, emptySince, playedAt } = save;
        if (playedAt !== undefined && !isFiniteNumber(playedAt)) return { at: undefined, place };
        newest = Math.max(newest ?? -Infinity, isFiniteNumber(emptySince) ? emptySince : savedAt, isFiniteNumber(playedAt) ? playedAt : -Infinity);
      }
      return { at: newest, place };
    } catch {
      return { at: undefined, place };
    }
  }

  // The same for a room we know: when saves that were there are gone, that is not "never played".
  async function readAgain({ id, lastPlayedAt }) {
    const { at, place } = await readLastPlayed(id);
    return { at: at === null && isFiniteNumber(lastPlayedAt) ? undefined : at, place };
  }

  async function loadRooms() {
    await folders.clearMaking();
    let names;
    try {
      names = await readPatiently(() => fsp.readdir(folders.roomsDir)) ?? [];
    } catch (cause) {
      // Without the list every phone would hear that its room is gone, and forget it.
      const err = new Error(`não consegui ler a pasta das salas: ${cause?.message || cause}`);
      err.code = 'ROOMS_UNREADABLE';
      throw err;
    }
    const queue = names.values();
    await Promise.all(Array.from({ length: READERS }, async () => {
      for (const name of queue) {
        const { info, why } = await folders.readInfo(name);
        if (info) {
          const { at, place } = await readLastPlayed(name);
          add(info, at, place);
        }
        else log('rooms', `não mexi na pasta de sala ${refOf(name)}: ${why}`, { force: true });
      }
    }));
  }

  // ---- State in memory -------------------------------------------------------
  // Resolves to whether the state is there. Joins at the same time share one opening: there are never two states of a room.
  function open(entry) {
    entry.opening ??= load(entry).finally(() => { entry.opening = null; });
    return entry.opening;
  }
  async function load(entry) {
    try {
      const { info, why } = await folders.readInfo(entry.id);
      if (!info) throw new Error(why);
      const { at } = await readAgain(entry);
      if (at !== undefined) entry.lastPlayedAt = at;
      entry.onDiskAt = at;
      const played = at !== null;
      entry.left ??= Object.create(null); // jobs and payments of people who left stay while the state comes and goes
      entry.room = await createRoom({
        info, dataDir: folders.of(entry.id), fresh: !played, mustLoad: played, left: entry.left, sim, now, mono, fsp, log: createLog(entry.ref),
      });
      return true;
    } catch (err) {
      log('rooms', `não consegui abrir a sala ${entry.ref}: ${err?.message || err}`);
      return false;
    }
  }

  // Lets the state go when nobody needs it and it is on disk, else saves it first. Nothing can come between that check and
  // the letting go; until then a join gets the state that is still here.
  function settle(entry) {
    const { room } = entry;
    if (!room || shuttingDown || entry.deletion || room.playerCount) return;
    if (room.saved) {
      entry.place = room.place;
      entry.room = null;
    } else void room.save().then((ok) => { if (ok) settle(entry); else unsaved.add(entry); });
  }
  function retryUnsaved() {
    const again = [...unsaved];
    unsaved.clear();
    for (const entry of again) settle(entry);
  }

  // Before the first player after a long time gets in, the disk has to know that the room is played: a crash right after the
  // welcome would else let it expire. Waits for that, but not for ever: a disk in trouble keeps nobody from playing.
  const isOldOnDisk = (entry) => !(now() - (entry.onDiskAt ?? -Infinity) < KEEP_UNPLAYED_MS);
  async function markPlayed(entry) {
    entry.marking ??= (async () => {
      const at = now();
      if (await entry.room.markPlayed()) entry.onDiskAt = at;
    })().finally(() => { entry.marking = null; });
    let timer;
    await Promise.race([entry.marking, new Promise((resolve) => { timer = setTimeout(resolve, MARK_WITHIN_MS); })]);
    clearTimeout(timer);
  }

  // ---- Open to everybody -------------------------------------------------------
  // Everything here happens at one go: there is no moment in which a room is locked and a visitor still inside.
  function lock(entry) {
    if (!entry.open) return;
    openKeys.delete(entry.open.key);
    entry.open = null;
    for (const [pid, seat] of [...seats]) if (seat.entry === entry && seat.visitor) sendAway(pid, seat, 'locked');
    tellOpen(entry);
  }
  function unlock(entry) {
    if (entry.open) return;
    entry.open = { key: randomBytes(12).toString('hex'), emptyAt: null };
    openKeys.set(entry.open.key, entry);
    tellOpen(entry);
  }
  function tellOpen(entry) {
    for (const seat of seats.values()) if (seat.entry === entry) sendJson(seat.socket, { t: 'room', open: Boolean(entry.open) });
  }
  function sendAway(pid, { entry, socket }, error) {
    seats.delete(pid);
    entry.room.leave(socket, pid);
    socket._playerId = null;
    turnAway(socket, { error });
    left(entry);
  }
  // Locks a room that nobody came back to. To be asked before anybody gets in or is told that it is open.
  function lockIfLeft(entry) {
    const { open } = entry;
    if (open && open.emptyAt !== null && mono() - open.emptyAt >= openGraceMs) lock(entry);
  }
  // Visitors only come to somebody: an open room without anybody inside is as good as locked for them.
  const takesVisitors = (entry) => Boolean(entry?.open && !entry.deletion && entry.room?.playerCount);

  function listOpen() {
    return [...openKeys.values()].reverse().filter(takesVisitors) // the last opened first
      .map((entry) => ({ key: entry.open.key, name: entry.name, players: entry.room.playerCount, places: MAX_PLAYERS, place: placeNow(entry) }))
      .sort((a, b) => (a.players >= MAX_PLAYERS) - (b.players >= MAX_PLAYERS))
      .slice(0, MAX_LISTED);
  }

  // ---- Players ---------------------------------------------------------------
  // Takes a checked player in. Resolves to {S, away, room} for the welcome, {error}, or null when nobody waits for it any more.
  // target: {room: its id} or {open: its key in the list, known: ids of rooms this phone was in by right}; playerId: the phone's own secret, to know who made the room.
  async function join({ room: id, open: key, known = [] }, socket, player, playerId) {
    const entry = key === undefined ? rooms.get(id) : openKeys.get(key);
    if (key !== undefined && !takesVisitors(entry)) return { error: 'locked' };
    if (!entry) return { error: 'room' };
    const turn = ++turns;
    let marked = false;
    try {
      // Whatever it waited for, everything may have changed: look again until it can go on at one go.
      while (!shuttingDown && rooms.get(entry.id) === entry) {
        if (entry.deletion) await entry.deletion; // it may fail, and the room stay
        else if (!entry.room) {
          if (!(await open(entry))) return { error: 'room' };
        } else if (!marked && isOldOnDisk(entry) && socket.readyState === WebSocket.OPEN) {
          marked = true;
          await markPlayed(entry);
        } else break;
      }
      if (shuttingDown || socket.readyState !== WebSocket.OPEN) return null;
      if (rooms.get(entry.id) !== entry) return { error: 'room' };
      return enter(entry, socket, player, turn, { key, invited: key === undefined || known.includes(entry.id), owner: openRooms && isOwner(entry, playerId) });
    } finally {
      settle(entry);
    }
  }

  // Everything that decides who gets in happens here at one go.
  function enter(entry, socket, player, turn, { key, invited, owner }) {
    const { room } = entry;
    if (key !== undefined && (entry.open?.key !== key || !takesVisitors(entry))) return { error: 'locked' };
    const seat = seats.get(player.id);
    if (seat?.turn > turn) { // this phone asked for another room later, and that one was ready first
      try { socket.close(1000, 'replaced'); } catch {}
      return null;
    }
    lockIfLeft(entry);
    // Who is inside by right, in another tab perhaps, does not become a visitor.
    const visitor = !invited && !owner && !(seat?.entry === entry && !seat.visitor);
    if (owner && seat?.entry !== entry && room.playerCount >= MAX_PLAYERS) { // visitors never keep out who made the room
      const last = [...seats].filter(([, s]) => s.entry === entry && s.visitor).sort(([, a], [, b]) => b.turn - a.turn)[0];
      if (last) sendAway(...last, 'full');
    }
    if (!seat && seats.size >= maxOnline) return { error: 'crowded' };
    const wasEmpty = room.playerCount === 0;
    const joined = room.join(socket, player);
    if (!joined.error || joined.error === 'view') entry.lastPlayedAt = now(); // in both cases a save follows
    if (joined.error) {
      if (joined.error === 'view' && seat?.entry === entry) seats.delete(player.id); // the room gave the old seat up as well
      if (entry.open && !room.playerCount) entry.open.emptyAt ??= mono();
      return joined;
    }
    seats.set(player.id, { entry, socket, turn, visitor, owner });
    if (entry.open) entry.open.emptyAt = null;
    socket._room = {
      message(pid, msg) {
        if (msg.t !== 'open') return room.message(pid, msg);
        if (!owner || typeof msg.on !== 'boolean' || seats.get(pid)?.socket !== socket) return false;
        if (msg.on) unlock(entry);
        else lock(entry);
        return true;
      },
      leave(from, pid) {
        if (seats.get(pid)?.socket !== from) return;
        room.leave(from, pid);
        seats.delete(pid);
        left(entry);
      },
    };
    if (seat && seat.entry !== entry) { // one phone plays in one room
      seat.entry.room.replace(player.id);
      left(seat.entry);
    }
    if (wasEmpty) void room.save(); // so that a crash does not forget that somebody played
    return {
      ...joined,
      room: {
        id: visitor ? visitIdOf(entry.id) : entry.id, name: entry.name, code: null,
        ...(openRooms ? { open: Boolean(entry.open), owner, visitor } : {}),
      },
    };
  }

  function left(entry) {
    entry.lastPlayedAt = now();
    if (entry.open && !entry.room?.playerCount) entry.open.emptyAt ??= mono();
    settle(entry);
  }

  // ---- Making ------------------------------------------------------------------
  // name and place are already checked. Resolves to {id} or {error}: 'max' or 'save'.
  // playerId: who makes it, when that shall be known.
  async function make(name, place, playerId) {
    if (shuttingDown) return { error: 'save' };
    if (rooms.size + making >= maxRooms) return { error: 'max' };
    making += 1;
    try {
      const info = await track(folders.write({ id: '', name, code: null, madeAt: now(), ...beginsAt(place), layouts: newLayouts(), ...(playerId ? { owner: ownerOf(playerId) } : {}) }));
      add(info, null);
      return { id: info.id };
    } catch (err) {
      log('rooms', `não consegui criar uma sala: ${err?.message || err}`, { force: true });
      return { error: 'save' };
    } finally {
      making -= 1;
    }
  }

  // ---- Removing ------------------------------------------------------------------
  // Whoever is inside plays on until the folder is moved: when that fails, nobody noticed anything.
  async function moveAway(entry) {
    await entry.opening; // it may still set a damaged file aside
    const { room } = entry;
    if (room && !(await room.seal())) {
      log('rooms', `não apaguei a sala ${entry.ref}: não consegui salvar o progresso mais recente`, { force: true });
      return false;
    }
    try {
      await folders.moveAway(entry.id);
    } catch (err) {
      log('rooms', `não consegui apagar a sala ${entry.ref}: ${err?.message || err}`, { force: true });
      room?.unseal();
      return false;
    }
    rooms.delete(entry.id);
    if (entry.open) openKeys.delete(entry.open.key);
    entry.open = null;
    refs.delete(entry.ref);
    entry.room = null;
    void room?.shutdown();
    for (const [pid, { entry: where, socket }] of seats) {
      if (where !== entry) continue;
      seats.delete(pid);
      socket._playerId = null;
      turnAway(socket, { error: 'room' });
    }
    await folders.syncMoved();
    return true;
  }
  // Resolves to whether the room is gone. The mark that nobody may come in is set at once.
  function startMoving(entry) {
    entry.deletion ??= track(moveAway(entry).finally(() => {
      entry.deletion = null;
      settle(entry);
    }));
    return entry.deletion;
  }
  async function remove(ref) {
    const entry = refs.get(ref);
    if (!entry) return { error: 'room' };
    if (shuttingDown) return { error: 'save' };
    return await startMoving(entry) ? {} : { error: 'save' };
  }

  function isForgotten({ madeAt }, lastPlayedAt) {
    if (lastPlayedAt === undefined) return false;
    return lastPlayedAt === null ? now() - madeAt >= KEEP_UNPLAYED_MS : now() - lastPlayedAt >= KEEP_PLAYED_MS;
  }
  // What is in memory only says which rooms to look at; the disk decides, now. Whoever comes in during that look wins.
  async function expire(entry) {
    const before = entry.lastPlayedAt;
    if (isInUse(entry) || !(before === undefined || isForgotten(entry, before))) return;
    const { info } = await folders.readInfo(entry.id); // without madeAt a time is missing too
    const { at, place } = info ? await readAgain(entry) : {};
    if (shuttingDown || isInUse(entry) || rooms.get(entry.id) !== entry) return;
    if (at === undefined || entry.lastPlayedAt !== before) return; // unequal: somebody came and has left again
    entry.lastPlayedAt = at;
    entry.place = place ?? entry.place;
    if (isForgotten(info, at)) await startMoving(entry);
  }
  const isInUse = (entry) => Boolean(entry.room || entry.opening || entry.deletion);
  async function eraseDeleted() {
    try {
      for (const name of await readPatiently(() => fsp.readdir(folders.deletedDir)) ?? []) {
        const at = DELETED_RE.exec(name)?.[1];
        if (shuttingDown) return;
        if (at && now() - Number(at) >= KEEP_DELETED_MS) await fsp.rm(path.join(folders.deletedDir, name), { recursive: true, force: true });
      }
    } catch (err) {
      log('rooms', `não consegui limpar as salas apagadas: ${err?.message || err}`, { force: true });
    }
  }
  // Removes the rooms nobody plays in any more and erases what was removed long ago.
  function tidy() {
    tidying ??= track((async () => {
      for (const entry of [...rooms.values()]) {
        if (shuttingDown) return;
        lockIfLeft(entry);
        await expire(entry);
      }
      await eraseDeleted();
    })()).finally(() => { tidying = null; });
    return tidying;
  }

  // ---- Looking up ------------------------------------------------------------------
  const placeNow = ({ room, place }) => room?.place ?? place;
  // Those of the ids that are rooms.
  const find = (ids) => [...new Set(ids)].flatMap((id) => rooms.get(id) ?? []).map((entry) => (
    { id: entry.id, name: entry.name, players: entry.room?.playerCount ?? 0, places: MAX_PLAYERS, place: placeNow(entry) }));

  // For the owner: never an id.
  function list() {
    return [...rooms.values()]
      .map((entry) => {
        const { ref, name, madeAt, lastPlayedAt, room } = entry, players = room?.playerCount ?? 0;
        return { ref, name, players, place: placeNow(entry), madeAt, lastPlayedAt: players ? now() : lastPlayedAt ?? null };
      })
      .sort((a, b) => (b.players > 0) - (a.players > 0) || (b.lastPlayedAt ?? -1) - (a.lastPlayedAt ?? -1) || b.madeAt - a.madeAt);
  }
  const status = () => ({
    players: seats.size, maxPlayers: maxOnline, rooms: rooms.size, maxRooms,
    activeRooms: new Set([...seats.values()].map(({ entry }) => entry)).size,
  });

  function start() {
    timers.push(setInterval(tidy, tidyEveryMs), setInterval(retryUnsaved, retrySaveMs));
    void tidy();
  }

  // Saves every state there is, whatever happens to the others, and lets loads, makings and removals end.
  // Resolves to whether all is saved.
  async function shutdown() {
    shuttingDown = true;
    timers.forEach(clearInterval);
    const results = await Promise.all([...rooms.values()].map(async (entry) => {
      try {
        if (entry.deletion && await entry.deletion) return true;
        await entry.opening;
        return entry.room ? await entry.room.shutdown() : true;
      } catch (err) {
        log('save', `sala ${entry.ref}: ${err?.message || err}`, { force: true });
        return false;
      }
    }));
    await Promise.allSettled([...underWay]);
    return results.every(Boolean);
  }

  await loadRooms();

  return { join, make, find, list, listOpen, status, remove, tidy, start, shutdown };
}

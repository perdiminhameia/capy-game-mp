// The list of rooms: loading them at the start, making and deleting them, and their codes.
import path from 'node:path';
import { randomInt } from 'node:crypto';
import { MAX_ROOMS, FIRST_ROOM_NAME, ROOM_NAME_MAX } from '../shared/config.js';
import { createRoom, isPlainObject, isFiniteNumber } from './room.js';

const FIRST = 'first';
const ID_CHARS = 'abcdefghijklmnopqrstuvwxyz0123456789';
const ID_LENGTH = 8;
const ROOM_ID_RE = /^[a-z0-9]{8}$/;
const CODE_RE = /^[0-9]{4}$/;
const CONTROL_RE = /[\u0000-\u001F\u007F-\u009F]/;

const FREE_TRIES = 5;
const WAIT_MS = 30_000;
const MAX_WAIT_MS = 10 * 60_000;
const MAX_ADDRESSES = 1000; // remembered per room

const isCode = (v) => typeof v === 'string' && CODE_RE.test(v);
// A code as it may be stored: null (open) or 4 digits.
export const isRoomCode = (v) => v === null || isCode(v);
// The trimmed name, or null when it cannot be one.
export function roomName(v) {
  if (typeof v !== 'string') return null;
  const name = v.trim();
  return name && name.length <= ROOM_NAME_MAX && !CONTROL_RE.test(name) ? name : null;
}
// By age; the id only keeps rooms of the same millisecond in one order.
const byAge = (a, b) => a.madeAt - b.madeAt || (a.id < b.id ? -1 : 1);

// Checks tries at one room's code and slows guessing down, separately for every network address.
function createCodeCheck(code, mono) {
  const tries = new Map(); // address -> {wrong, until}; the least recently wrong address first
  return (address, given) => {
    if (code === null) return null;
    const entry = tries.get(address);
    const left = entry ? entry.until - mono() : 0;
    if (left > 0) return { error: 'wait', seconds: Math.ceil(left / 1000) };
    if (given === undefined || given === null) return { error: 'code' };
    if (given === code) {
      tries.delete(address);
      return null;
    }
    const wrong = (entry?.wrong ?? 0) + 1;
    const wait = wrong < FREE_TRIES ? 0 : Math.min(MAX_WAIT_MS, WAIT_MS * 2 ** (wrong - FREE_TRIES));
    tries.delete(address);
    tries.set(address, { wrong, until: wait ? mono() + wait : 0 });
    if (tries.size > MAX_ADDRESSES) tries.delete(tries.keys().next().value);
    return { error: 'code' };
  };
}

// createLog(room id | null) -> log(kind, message, opts)
export async function createRooms({ dataDir, sim, now, mono, fsp, createLog }) {
  const roomsDir = path.join(dataDir, 'rooms');
  const deletedDir = path.join(dataDir, 'deleted');
  const log = createLog(null);
  const rooms = new Map(); // every room there is, also one whose folder is just being moved away
  const making = new Set(); // promises of rooms not in `rooms` yet; each takes one of the places
  let shuttingDown = false;

  async function openRoom(info, dir, fresh) {
    const room = await createRoom({
      info, dataDir: dir, fresh, sim, now, mono, fsp, log: createLog(info.id === FIRST ? null : info.id),
    });
    room.checkCode = createCodeCheck(info.code, mono);
    room.deletion = null;
    return room;
  }

  async function fsyncDir(dir) {
    try {
      const handle = await fsp.open(dir, 'r');
      try { await handle.sync(); } finally { await handle.close(); }
    } catch {}
  }

  // ---- Loading -------------------------------------------------------------
  // The content of a room.json, or null. Why it is unusable stays unsaid: a parser's message may quote the code.
  async function readRoomInfo(id) {
    let info;
    try {
      info = JSON.parse(await fsp.readFile(path.join(roomsDir, id, 'room.json'), 'utf8'));
    } catch {
      return null;
    }
    if (!isPlainObject(info) || info.version !== 1 || info.id !== id || !isFiniteNumber(info.madeAt)) return null;
    if (typeof info.name !== 'string' || roomName(info.name) !== info.name || !isRoomCode(info.code)) return null;
    return { id, name: info.name, code: info.code, madeAt: info.madeAt };
  }

  async function loadRooms() {
    let entries;
    try {
      entries = await fsp.readdir(roomsDir);
    } catch (err) {
      if (err?.code !== 'ENOENT') log('rooms', `could not read the rooms folder: ${err?.message || err}`, { force: true });
      return;
    }
    const leaveAlone = (entry, why) => log('rooms', `left the folder ${JSON.stringify(entry.slice(0, 60))} in rooms alone: ${why}`, { force: true });
    const infos = [];
    for (const entry of entries) {
      const info = ROOM_ID_RE.test(entry) ? await readRoomInfo(entry) : null;
      if (info) infos.push(info);
      else leaveAlone(entry, 'not a room, or its room.json is missing or unusable');
    }
    for (const info of infos.sort(byAge)) {
      if (rooms.size >= MAX_ROOMS) {
        leaveAlone(info.id, `there are already ${MAX_ROOMS} rooms`);
        continue;
      }
      try {
        rooms.set(info.id, await openRoom(info, path.join(roomsDir, info.id), false));
      } catch (err) {
        leaveAlone(info.id, err?.code === 'SAVE_UNUSABLE'
          ? 'its save is unusable and could not be set aside'
          : `it could not be loaded: ${err?.message || err}`);
      }
    }
  }

  // ---- Making --------------------------------------------------------------
  async function writeRoom(info) {
    await fsp.mkdir(roomsDir, { recursive: true });
    let dir;
    for (let attempt = 1; ; attempt++) {
      info.id = Array.from({ length: ID_LENGTH }, () => ID_CHARS[randomInt(ID_CHARS.length)]).join('');
      dir = path.join(roomsDir, info.id);
      try {
        await fsp.mkdir(dir); // not recursive: fails when the id is taken, by whatever it is
        break;
      } catch (err) {
        if (err?.code !== 'EEXIST' || attempt >= 10) throw err;
      }
    }
    const file = path.join(dir, 'room.json');
    const tmp = `${file}.tmp-${process.pid}`;
    let handle = null;
    try {
      const room = await openRoom(info, dir, true);
      handle = await fsp.open(tmp, 'w');
      await handle.writeFile(JSON.stringify({ version: 1, ...info }));
      await handle.sync();
      await handle.close();
      handle = null;
      await fsp.rename(tmp, file); // from here on it is a room; nothing after this can fail
      await fsyncDir(dir);
      await fsyncDir(roomsDir);
      await fsyncDir(dataDir);
      return room;
    } catch (err) {
      if (handle) { try { await handle.close(); } catch {} }
      for (const leftover of [tmp, file]) { try { await fsp.unlink(leftover); } catch {} }
      try { await fsp.rmdir(dir); } catch {}
      throw err;
    }
  }

  // name and code are already checked. Returns {id} or {error}: 'max' or 'save'.
  async function make(name, code) {
    if (shuttingDown) return { error: 'save' };
    if (rooms.size + making.size >= MAX_ROOMS) return { error: 'max' };
    const work = writeRoom({ id: '', name, code, madeAt: now() });
    making.add(work);
    try {
      const room = await work;
      rooms.set(room.id, room);
      return { id: room.id };
    } catch (err) {
      log('rooms', `could not make a room: ${err?.message || err}`, { force: true });
      return { error: 'save' };
    } finally {
      making.delete(work);
    }
  }

  // ---- Deleting ------------------------------------------------------------
  async function moveAway(room) {
    await room.seal();
    try {
      await fsp.mkdir(deletedDir, { recursive: true });
      await fsp.rename(room.dataDir, path.join(deletedDir, `${room.id}-${now()}`));
    } catch (err) {
      log('rooms', `could not delete room ${room.id}: ${err?.message || err}`, { force: true });
      room.unseal();
      return false;
    }
    rooms.delete(room.id);
    await fsyncDir(deletedDir);
    await fsyncDir(roomsDir);
    await fsyncDir(dataDir);
    return true;
  }

  // Returns {} or {error, seconds?}. The checks and the mark that closes the room to players happen at one go.
  async function remove(id, address, code) {
    const room = get(id);
    if (!room) return { error: 'room' };
    if (room.id === FIRST) return { error: 'first' };
    const refused = room.checkCode(address, code);
    if (refused) return refused;
    if (room.playerCount > 0) return { error: 'busy' };
    if (shuttingDown) return { error: 'save' };
    room.deletion = moveAway(room);
    const moved = await room.deletion;
    room.deletion = null;
    return moved ? {} : { error: 'save' };
  }

  // ---- Looking up ----------------------------------------------------------
  // The room a player may enter or delete; one being deleted is gone for everybody, unless moving it away fails.
  function get(id) {
    const room = typeof id === 'string' ? rooms.get(id) : undefined;
    return room && !room.deletion ? room : null;
  }

  function list() {
    return [...rooms.values()]
      .filter((room) => !room.deletion)
      .sort((a, b) => (b.id === FIRST) - (a.id === FIRST) || byAge(a, b));
  }

  // Saves every room, whatever happens to the others. Resolves to whether all of it worked.
  async function shutdown() {
    shuttingDown = true;
    const results = await Promise.all([...rooms.values()].map(async (room) => {
      try {
        if (room.deletion && await room.deletion) return true;
        return await room.shutdown();
      } catch (err) {
        log('save', `room ${room.id}: ${err?.message || err}`, { force: true });
        return false;
      }
    }));
    await Promise.allSettled([...making]);
    return results.every(Boolean);
  }

  // First the first room: when its save is unusable the server does not start, and nothing else has been touched.
  rooms.set(FIRST, await openRoom({ id: FIRST, name: FIRST_ROOM_NAME, code: null, madeAt: 0 }, dataDir, false));
  await loadRooms();

  return { get, list, make, remove, shutdown };
}

// The list of rooms: loading them at the start, making and deleting them, and their codes.
import path from 'node:path';
import { randomInt } from 'node:crypto';
import { MAX_ROOMS, FIRST_ROOM_NAME, ROOM_NAME_MAX, newLayouts } from '../shared/config.js';
import { beginsAt, createRoom, isPlainObject, isFiniteNumber, roomPlace } from './room.js';
import { readPatiently, fsyncDir } from './files.js';

const FIRST = 'first';
const ID_CHARS = 'abcdefghijklmnopqrstuvwxyz0123456789';
const ID_LENGTH = 8;
const CODE_RE = /^[0-9]{4}$/;
const OWNER_RE = /^[0-9a-f]{16}:[0-9a-f]{64}$/; // public server: who made the room, salted and hashed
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

// The folders of rooms on disk: reading a room.json, building a room and moving one away. The public server has the same.
export function createRoomFolders({ dataDir, idLength, now, fsp, log }) {
  const roomsDir = path.join(dataDir, 'rooms');
  const makingDir = path.join(dataDir, 'making'); // rooms are built here; what a crash leaves was never a room
  const deletedDir = path.join(dataDir, 'deleted');
  const idRe = new RegExp(`^[a-z0-9]{${idLength}}$`);
  const of = (id) => path.join(roomsDir, id);

  // {info} from a room.json, or {why} it is unusable. A parser's message is not told: it may quote the code.
  async function readInfo(id) {
    const unusable = { why: 'não é uma sala, ou o room.json não existe ou está estragado' };
    if (!idRe.test(id)) return unusable;
    let text;
    try {
      text = await readPatiently(() => fsp.readFile(path.join(of(id), 'room.json'), 'utf8'));
    } catch (err) {
      return { why: `não consegui ler o room.json: ${err?.message || err}` };
    }
    let info;
    try {
      info = JSON.parse(text);
    } catch {
      return unusable;
    }
    if (!isPlainObject(info) || info.version !== 1 || info.id !== id || !isFiniteNumber(info.madeAt)) return unusable;
    if (typeof info.name !== 'string' || roomName(info.name) !== info.name || !isRoomCode(info.code)) return unusable;
    const owner = typeof info.owner === 'string' && OWNER_RE.test(info.owner) ? { owner: info.owner } : {};
    // A place this version doesn't know (or nonsense) is no reason to lose a room: it is taken as one that began in spring.
    return { info: { id, name: info.name, code: info.code, madeAt: info.madeAt, ...owner, ...beginsAt(roomPlace(info.place)), ...(isPlainObject(info.layouts) && { layouts: info.layouts }) } };
  }

  async function clearMaking() {
    try {
      await fsp.rm(makingDir, { recursive: true, force: true });
    } catch (err) {
      log('rooms', `não consegui apagar restos de salas incompletas: ${err?.message || err}`, { force: true });
    }
  }

  async function isTaken(file) {
    try {
      await fsp.lstat(file);
      return true;
    } catch (err) {
      if (err?.code === 'ENOENT') return false;
      throw err;
    }
  }

  // Builds the whole folder aside and moves it into place as the last step. Returns false when the id is taken.
  async function build(info, prepare) {
    const dir = of(info.id);
    const aside = path.join(makingDir, info.id);
    try {
      await fsp.mkdir(aside);
    } catch (err) {
      if (err?.code === 'EEXIST') return false;
      throw err;
    }
    let handle = null;
    try {
      await prepare();
      handle = await fsp.open(path.join(aside, 'room.json'), 'w');
      await handle.writeFile(JSON.stringify({ version: 1, ...info }));
      await handle.sync();
      await handle.close();
      handle = null;
      await fsyncDir(fsp, aside, log);
      const taken = await isTaken(dir); // asked last: a rename would replace an empty folder without a word
      if (!taken) {
        await fsp.rename(aside, dir); // from here on it is a room; nothing after this can fail
        await fsyncDir(fsp, roomsDir, log);
        await fsyncDir(fsp, dataDir, log);
        return true;
      }
    } catch (err) {
      if (handle) { try { await handle.close(); } catch {} }
      await removeAside(aside);
      throw err;
    }
    await removeAside(aside);
    return false;
  }

  async function removeAside(aside) {
    try {
      await fsp.rm(aside, { recursive: true, force: true });
    } catch (err) {
      log('rooms', `não consegui apagar uma sala incompleta; o próximo início apaga: ${err?.message || err}`);
    }
  }

  // Gives the room an id nobody has and puts its folder into place. prepare() runs, with the id known, before it is one.
  async function write(info, prepare = () => {}) {
    await fsp.mkdir(roomsDir, { recursive: true });
    await fsp.mkdir(makingDir, { recursive: true });
    for (let attempt = 0; attempt < 10; attempt++) {
      info.id = Array.from({ length: idLength }, () => ID_CHARS[randomInt(ID_CHARS.length)]).join('');
      if (await build(info, prepare)) return info;
    }
    throw new Error('nenhum identificador livre');
  }

  async function moveAway(id) {
    await fsp.mkdir(deletedDir, { recursive: true });
    await fsp.rename(of(id), path.join(deletedDir, `${id}-${now()}`));
  }
  async function syncMoved() {
    await fsyncDir(fsp, deletedDir, log);
    await fsyncDir(fsp, roomsDir, log);
    await fsyncDir(fsp, dataDir, log);
  }

  return { roomsDir, deletedDir, of, readInfo, clearMaking, write, moveAway, syncMoved };
}

// createLog(room id | null) -> log(kind, message, opts)
export async function createRooms({ dataDir, sim, now, mono, fsp, createLog }) {
  const log = createLog(null);
  const folders = createRoomFolders({ dataDir, idLength: ID_LENGTH, now, fsp, log });
  const rooms = new Map(); // every room there is, also one whose folder is just being moved away
  let making = 0; // how many are not in `rooms` yet; each takes one of the places
  const underWay = new Set(); // promises of every making and deleting until its last write
  let shuttingDown = false;

  async function openRoom(info, dir, fresh) {
    const room = await createRoom({
      info, dataDir: dir, fresh, sim, now, mono, fsp, log: createLog(info.id === FIRST ? null : info.id),
    });
    room.checkCode = createCodeCheck(info.code, mono);
    room.deletion = null;
    return room;
  }

  // ---- Loading -------------------------------------------------------------
  async function loadRooms() {
    await folders.clearMaking();
    let entries;
    try {
      entries = await readPatiently(() => fsp.readdir(folders.roomsDir)) ?? [];
    } catch (err) {
      log('rooms', `não consegui ler a pasta das salas: ${err?.message || err}`, { force: true });
      return;
    }
    const leaveAlone = (entry, why) => log('rooms', `não mexi na pasta ${JSON.stringify(entry.slice(0, 60))} das salas: ${why}`, { force: true });
    const infos = [];
    for (const entry of entries) {
      const { info, why } = await folders.readInfo(entry);
      if (info) infos.push(info);
      else leaveAlone(entry, why);
    }
    for (const info of infos.sort(byAge)) {
      if (rooms.size >= MAX_ROOMS) {
        leaveAlone(info.id, `já existem ${MAX_ROOMS} salas`);
        continue;
      }
      try {
        rooms.set(info.id, await openRoom(info, folders.of(info.id), false));
      } catch (err) {
        const why = {
          SAVE_UNUSABLE: 'o progresso está estragado e não consegui guardar uma cópia',
          SAVE_UNREADABLE: 'o progresso existe, mas não consegui ler',
        }[err?.code];
        leaveAlone(info.id, why ?? `não consegui abrir: ${err?.message || err}`);
      }
    }
  }

  // ---- Making --------------------------------------------------------------
  async function writeRoom(info) {
    let room;
    await folders.write(info, async () => { room = await openRoom(info, folders.of(info.id), true); });
    return room;
  }

  // close() waits for what is tracked.
  function track(work) {
    underWay.add(work);
    const done = () => underWay.delete(work);
    work.then(done, done);
    return work;
  }

  // name, code and place are already checked. Returns {id} or {error}: 'max' or 'save'.
  async function make(name, code, place) {
    if (shuttingDown) return { error: 'save' };
    if (rooms.size + making >= MAX_ROOMS) return { error: 'max' };
    making += 1;
    try {
      const room = await track(writeRoom({ id: '', name, code, madeAt: now(), ...beginsAt(place), layouts: newLayouts() }));
      rooms.set(room.id, room);
      return { id: room.id };
    } catch (err) {
      log('rooms', `não consegui criar uma sala: ${err?.message || err}`, { force: true });
      return { error: 'save' };
    } finally {
      making -= 1;
    }
  }

  // ---- Deleting ------------------------------------------------------------
  async function moveAway(room) {
    if (!(await room.seal())) {
      log('rooms', `não apaguei a sala ${room.id}: não consegui salvar o progresso mais recente`, { force: true });
      return false;
    }
    try {
      await folders.moveAway(room.id);
    } catch (err) {
      log('rooms', `não consegui apagar a sala ${room.id}: ${err?.message || err}`, { force: true });
      room.unseal();
      return false;
    }
    rooms.delete(room.id);
    await folders.syncMoved();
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
    room.deletion = track(moveAway(room));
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

  // Saves every room, whatever happens to the others, and lets makings and deletings end. Resolves to whether all is saved.
  async function shutdown() {
    shuttingDown = true;
    const results = await Promise.all([...rooms.values()].map(async (room) => {
      try {
        if (room.deletion && await room.deletion) return true;
        return await room.shutdown();
      } catch (err) {
        log('save', `sala ${room.id}: ${err?.message || err}`, { force: true });
        return false;
      }
    }));
    await Promise.allSettled([...underWay]);
    return results.every(Boolean);
  }

  // First the first room: when its save is unusable the server does not start, and nothing else has been touched.
  rooms.set(FIRST, await openRoom({ id: FIRST, name: FIRST_ROOM_NAME, code: null, madeAt: 0 }, dataDir, false));
  await loadRooms();

  return { get, list, make, remove, shutdown };
}

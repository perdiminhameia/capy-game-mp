// What one network address, one socket and everybody together may do on the public server (docs/PUBLIC.md). All of it lives in
// memory only and is forgotten: addresses are never written down.
import net from 'node:net';

const HOUR = 60 * 60_000;
const DAY = 24 * HOUR;

// `burst` at once, refilled `perSecond`; `count` in any `ms`.
export const LIMITS = {
  // one address: people in one restaurant share it
  socketsPerAddress: 40,
  roomsPerAddress: [{ count: 20, ms: HOUR }, { count: 60, ms: DAY }],
  requests: { burst: 1500, perSecond: 40 }, // a phone opening the page makes about 30
  joins: { burst: 60, perSecond: 1 },
  // all addresses together
  newRooms: [{ count: 300, ms: HOUR }],
  sockets: 200,
  rooms: 5000,
  // one socket
  joinWithinMs: 10_000,
  messages: { burst: 120, perSecond: 60 },
  droppedMessages: 600,
  bufferedBytes: 256 * 1024, // waiting to be sent to somebody who does not read
  unreadAnswers: 1_000, // small answers take ten times their bytes: how many messages while our side never gets empty
  checkEveryMs: 1_000,
  closeWithinMs: 2_000, // after that a socket we close is cut off, whatever the other side says
  // the table of addresses
  addresses: 10_000,
  forgetMs: DAY,
};

const isLoopback = (ip) => ip === '::1' || /^127\./.test(ip);

// An address as the limits count it: IPv4 as it is, however it is written; IPv6 by /64, which is one household. null: not one.
export function network(text) {
  const ip = text.replace(/%.*$/, '');
  if (net.isIPv4(ip)) return ip;
  if (!net.isIPv6(ip)) return null;
  const [head, tail] = new URL(`http://[${ip}]/`).hostname.slice(1, -1).split('::'); // the URL parser knows every spelling
  const [first, last] = [head, tail].map((part) => (part ? part.split(':') : []));
  const groups = [...first, ...Array(8 - first.length - last.length).fill('0'), ...last].map((group) => parseInt(group, 16));
  if (groups.slice(0, 5).every((group) => group === 0) && groups[5] === 0xffff) {
    return groups.slice(6).flatMap((group) => [group >> 8, group & 255]).join('.');
  }
  return `${groups.slice(0, 4).map((group) => group.toString(16)).join(':')}::/64`;
}

// Where a request comes from. Only our own proxy, on this computer, is believed about it, and only what it added itself: the
// last entry. Everything before that is what the visitor claims.
export function clientAddress(req) {
  const ip = String(req.socket.remoteAddress ?? '').replace(/^::ffff:/i, '');
  if (isLoopback(ip)) {
    const said = network(String(req.headers['x-forwarded-for'] ?? '').split(',').at(-1).trim());
    if (said) return said;
  }
  return isLoopback(ip) ? 'loopback' : network(ip) ?? 'unknown';
}

export function createLimits({ mono, limits = LIMITS }) {
  const addresses = new Map(); // address -> what it did; the one not seen for the longest time first
  const everybody = { rooms: [] };
  let sockets = 0;

  const newBucket = (rule) => ({ tokens: rule.burst, at: mono() });
  // Takes one out. Returns 0, or the seconds until there is one again.
  function take(bucket, { burst, perSecond }) {
    const t = mono();
    bucket.tokens = Math.min(burst, bucket.tokens + Math.max(0, t - bucket.at) / 1000 * perSecond);
    bucket.at = t;
    if (bucket.tokens < 1) return Math.max(1, Math.ceil((1 - bucket.tokens) / perSecond));
    bucket.tokens -= 1;
    return 0;
  }
  // The seconds until one more fits into every window, given the times of the others.
  function wait(times, windows) {
    const t = mono();
    let ms = 0;
    for (const { count, ms: length } of windows) {
      const oldest = times.at(-count); // the one that has to leave the window first
      if (oldest !== undefined) ms = Math.max(ms, oldest + length - t);
    }
    return ms > 0 ? Math.max(1, Math.ceil(ms / 1000)) : 0;
  }
  const longest = (windows) => Math.max(...windows.map(({ count }) => count));

  function forget() {
    for (const [address, entry] of addresses) {
      if (mono() - entry.seenAt < limits.forgetMs) break;
      if (!entry.sockets) addresses.delete(address);
    }
  }
  function see(address) {
    let entry = addresses.get(address);
    if (entry) addresses.delete(address);
    else entry = { requests: newBucket(limits.requests), joins: newBucket(limits.joins), rooms: [], sockets: 0, seenAt: 0 };
    entry.seenAt = mono();
    addresses.set(address, entry);
    forget();
    if (addresses.size > limits.addresses) {
      for (const [other, { sockets: open }] of addresses) { // open sockets have to stay counted; there are few
        if (open || other === address) continue;
        addresses.delete(other);
        break;
      }
    }
    return entry;
  }

  return {
    get sockets() { return sockets; },
    get addresses() { return addresses.size; },
    forget,
    // These return 0 when it is fine, or the seconds to wait.
    request: (address) => take(see(address).requests, limits.requests),
    join: (address) => take(see(address).joins, limits.joins),
    // {seconds} to wait, or {undo}: undo() when no room came of it.
    newRoom(address) {
      const { rooms } = see(address);
      const seconds = Math.max(wait(rooms, limits.roomsPerAddress), wait(everybody.rooms, limits.newRooms));
      if (seconds) return { seconds };
      const at = mono();
      const counted = [[rooms, limits.roomsPerAddress], [everybody.rooms, limits.newRooms]];
      for (const [times, windows] of counted) {
        times.push(at);
        if (times.length > longest(windows)) times.shift();
      }
      return { undo() { for (const [times] of counted) if (times.includes(at)) times.splice(times.lastIndexOf(at), 1); } };
    },
    hasSocketLeft: (address) => sockets < limits.sockets && see(address).sockets < limits.socketsPerAddress,
    // Counts an open socket; call what it returns once when it is closed.
    openSocket(address) {
      const entry = see(address);
      entry.sockets += 1;
      sockets += 1;
      return () => {
        entry.sockets -= 1;
        sockets -= 1;
        if (addresses.get(address) === entry) see(address);
      };
    },
    // For one socket: a function that says about each message 'ok', 'drop' or 'close'.
    messages() {
      const bucket = newBucket(limits.messages);
      let dropped = 0;
      return () => {
        if (!take(bucket, limits.messages)) return 'ok';
        dropped += 1;
        return dropped > limits.droppedMessages ? 'close' : 'drop';
      };
    },
  };
}

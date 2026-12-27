// The limits of the public server by themselves, with a clock in the test's hands.
import test from 'node:test';
import assert from 'node:assert/strict';
import { LIMITS, network, clientAddress, createLimits } from '../server/limits.js';

const HOUR = 3600_000;
const DAY = 24 * HOUR;
const req = (remoteAddress, forwarded) => ({ socket: { remoteAddress }, headers: forwarded === undefined ? {} : { 'x-forwarded-for': forwarded } });
function setUp(limits = {}) {
  const clock = { t: 5_000_000 };
  return { clock, limits: createLimits({ mono: () => clock.t, limits: { ...LIMITS, ...limits } }) };
}

test('addresses: IPv4 however it is written, IPv6 by /64, nothing else', () => {
  assert.equal(network('203.0.113.9'), '203.0.113.9');
  for (const same of ['::ffff:203.0.113.9', '::FFFF:cb00:7109', '0:0:0:0:0:ffff:cb00:7109']) assert.equal(network(same), '203.0.113.9', same);
  const home = network('2001:db8:1:2::1');
  assert.equal(home, '2001:db8:1:2::/64');
  for (const same of ['2001:db8:1:2:ffff:ffff:ffff:ffff', '2001:0DB8:0001:0002::', '2001:db8:1:2::9%eth0']) assert.equal(network(same), home, same);
  assert.notEqual(network('2001:db8:1:3::1'), home);
  assert.equal(network('1::'), '1:0:0:0::/64');
  for (const odd of ['', 'x', '1.2.3', '1.2.3.4:80', '[::1]', 'unknown']) assert.equal(network(odd), null, odd);
});

test('X-Forwarded-For is believed only from loopback, and only its last entry', () => {
  assert.equal(clientAddress(req('198.51.100.7', '203.0.113.9')), '198.51.100.7', 'a stranger writes what he wants');
  assert.equal(clientAddress(req('::ffff:198.51.100.7', '203.0.113.9')), '198.51.100.7');
  assert.equal(clientAddress(req('2001:db8::7', '203.0.113.9')), '2001:db8:0:0::/64');
  for (const proxy of ['127.0.0.1', '::ffff:127.0.0.1', '::1']) {
    assert.equal(clientAddress(req(proxy, '10.0.0.1, 1.1.1.1,203.0.113.9')), '203.0.113.9', proxy);
    assert.equal(clientAddress(req(proxy, '203.0.113.9, nonsense')), clientAddress(req(proxy)), 'not the next best entry');
  }
  assert.equal(clientAddress(req('128.0.0.1', '203.0.113.9')), '128.0.0.1');
});

test('requests and joins: a burst, a refill, and every address by itself', () => {
  const { clock, limits } = setUp();
  for (let i = 0; i < 1500; i++) assert.equal(limits.request('a'), 0);
  assert.equal(limits.request('a'), 1);
  assert.equal(limits.request('b'), 0, 'somebody else notices nothing');
  assert.equal(limits.join('a'), 0, 'joins are counted by themselves');
  clock.t += 1000;
  for (let i = 0; i < 40; i++) assert.equal(limits.request('a'), 0);
  assert.equal(limits.request('a'), 1);
  for (let i = 0; i < 60; i++) assert.equal(limits.join('b'), 0);
  assert.equal(limits.join('b'), 1);
  clock.t += 1000;
  assert.equal(limits.join('b'), 0);
  assert.equal(limits.join('b'), 1);
});

test('new rooms: 20 an hour and 60 a day per address, 300 an hour for all', () => {
  const { clock, limits } = setUp();
  const make = (address, count) => { for (let i = 0; i < count; i++) assert.equal(limits.newRoom(address).seconds, undefined, `${address} ${i}`); };
  make('a', 20);
  assert.equal(limits.newRoom('a').seconds, 3600);
  make('b', 1);
  clock.t += HOUR - 10_000;
  assert.equal(limits.newRoom('a').seconds, 10);
  clock.t += 10_000;
  make('a', 20);
  clock.t += HOUR;
  make('a', 20);
  clock.t += HOUR;
  assert.equal(limits.newRoom('a').seconds, 21 * 3600, 'sixty a day');
  clock.t = 5_000_000 + 2 * DAY;
  for (let i = 0; i < 100; i++) limits.newRoom('greedy'); // 80 of them refused, which cost the others nothing
  for (let i = 0; i < 14; i++) make(`c${i}`, 20);
  assert.equal(limits.newRoom('late').seconds, 3600, 'three hundred in all');
});

test('a room that could not be made does not count', () => {
  const { limits } = setUp({ roomsPerAddress: [{ count: 1, ms: HOUR }], newRooms: [{ count: 1, ms: HOUR }] });
  limits.newRoom('a').undo();
  const second = limits.newRoom('a');
  assert.equal(second.seconds, undefined);
  assert.equal(limits.newRoom('b').seconds, 3600);
});

test('sockets: 40 per address, 200 in all, given back when they close', () => {
  const { limits } = setUp();
  const open = (address, count) => Array.from({ length: count }, () => { assert.ok(limits.hasSocketLeft(address)); return limits.openSocket(address); });
  const [first] = open('a', 40);
  assert.equal(limits.hasSocketLeft('a'), false);
  assert.equal(limits.hasSocketLeft('b'), true);
  first();
  assert.equal(limits.hasSocketLeft('a'), true);
  for (const address of ['b', 'c', 'd', 'e']) open(address, 40);
  assert.equal(limits.sockets, 199);
  const [last] = open('f', 1);
  assert.equal(limits.hasSocketLeft('g'), false);
  last();
  assert.equal(limits.hasSocketLeft('g'), true);
});

test('the table of addresses is bounded, forgets after a day, and never open sockets', () => {
  const { clock, limits } = setUp({ addresses: 100, socketsPerAddress: 1 });
  const close = limits.openSocket('player');
  for (let i = 0; i < 1000; i++) limits.request(`stranger ${i}`);
  assert.equal(limits.addresses, 100);
  assert.equal(limits.hasSocketLeft('player'), false, 'still counted');
  clock.t += DAY + 1;
  limits.forget();
  assert.equal(limits.addresses, 1);
  assert.equal(limits.hasSocketLeft('player'), false);
  close();
  assert.equal(limits.sockets, 0);
  clock.t += DAY + 1;
  limits.forget();
  assert.equal(limits.addresses, 0);
});

test('messages: 120 at once, 60 a second, and after 600 dropped ones the end', () => {
  const { clock, limits } = setUp();
  const judge = limits.messages();
  const count = (n) => { const seen = {}; for (let i = 0; i < n; i++) { const v = judge(); seen[v] = (seen[v] ?? 0) + 1; } return seen; };
  assert.deepEqual(count(121), { ok: 120, drop: 1 });
  clock.t += 1000;
  assert.deepEqual(count(659), { ok: 60, drop: 599 });
  assert.deepEqual(count(1), { close: 1 });
  assert.equal(limits.messages()(), 'ok', 'another socket has its own count');
});

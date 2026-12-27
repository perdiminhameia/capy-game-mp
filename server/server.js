import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createGameServer } from './app.js';
import * as sim from '../shared/sim.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const parsedPort = Number.parseInt(process.env.PORT || '8377', 10);
const port = Number.isFinite(parsedPort) && parsedPort > 0 ? parsedPort : 8377;
const host = '0.0.0.0';

function lanAddresses() {
  const seen = new Set();
  const out = [];
  let interfaces;
  try {
    interfaces = os.networkInterfaces();
  } catch {
    return out;
  }
  for (const [name, addrs] of Object.entries(interfaces || {})) {
    const lower = name.toLowerCase();
    if (
      lower.startsWith('lo') ||
      lower.startsWith('docker') ||
      lower.startsWith('br-') ||
      lower.startsWith('br') && lower.includes('docker') ||
      lower.startsWith('veth') ||
      lower.startsWith('tailscale') ||
      lower.includes('docker') ||
      lower.includes('veth') ||
      lower.includes('tailscale')
    ) {
      continue;
    }
    for (const addr of addrs || []) {
      if (!addr || addr.family !== 'IPv4' || addr.internal) continue;
      if (seen.has(addr.address)) continue;
      seen.add(addr.address);
      out.push(addr.address);
    }
  }
  return out;
}

const server = await createGameServer({
  port,
  host,
  dataDir: path.resolve(here, '..', 'data'),
  clientDir: path.resolve(here, '..', 'client'),
  sharedDir: path.resolve(here, '..', 'shared'),
  sim,
});

console.log(`Capybara Springs is running.`);
console.log(`Open it on this computer: http://127.0.0.1:${server.port}/`);
console.log(`Open it on this computer: http://localhost:${server.port}/`);
for (const ip of lanAddresses()) {
  console.log(`Open it on your phone (same Wi-Fi): http://${ip}:${server.port}/`);
}
console.log(`Save file: ${path.resolve(here, '..', 'data', 'save.json')}`);

let shuttingDown = false;
async function shutdown() {
  if (shuttingDown) return;
  shuttingDown = true;
  try {
    await server.close();
  } catch {
    // exit anyway
  }
  process.exit(0);
}
process.on('SIGINT', () => { void shutdown(); });
process.on('SIGTERM', () => { void shutdown(); });

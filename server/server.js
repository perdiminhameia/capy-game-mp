import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createGameServer } from './app.js';
import * as sim from '../shared/sim.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const parsedPort = Number.parseInt(process.env.PORT || '8377', 10);
const port = Number.isFinite(parsedPort) && parsedPort >= 0 ? parsedPort : 8377;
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

let server;
try {
  server = await createGameServer({
    port,
    host,
    dataDir: path.resolve(here, '..', 'data'),
    clientDir: path.resolve(here, '..', 'client'),
    sharedDir: path.resolve(here, '..', 'shared'),
    sim,
    lan: () => {
      const [ip] = lanAddresses();
      return ip ? `http://${ip}:${server.port}` : null;
    },
  });
} catch (err) {
  if (err && err.code === 'EADDRINUSE') {
    process.stdout.write(
      `O Capybara Springs não abriu: a porta ${port} já está em uso. Talvez o jogo já esteja aberto em outro terminal.\n`,
    );
    process.exit(1);
  }
  if (err && (err.code === 'SAVE_UNUSABLE' || err.code === 'SAVE_UNREADABLE')) {
    process.stdout.write(`O Capybara Springs não abriu: ${err.message}\n`);
    process.exit(1);
  }
  console.error('O Capybara Springs não abriu por um erro inesperado:', err);
  process.exit(1);
}

console.log(`O Capybara Springs está pronto!`);
console.log(`Abra neste computador: http://127.0.0.1:${server.port}/`);
for (const ip of lanAddresses()) {
  console.log(`Abra no celular (mesmo Wi-Fi): http://${ip}:${server.port}/`);
}
console.log(`O progresso fica salvo em: ${path.resolve(here, '..', 'data')}`);
console.log('Deixe esta janela aberta enquanto jogam. Para parar, aperte Ctrl + C.');

let shuttingDown = false;
async function shutdown() {
  if (shuttingDown) return; // a second signal must not disturb shutdown
  shuttingDown = true;
  try {
    await server.close();
  } catch {
    console.error('O Capybara Springs não conseguiu salvar antes de fechar. Confira o espaço no disco.');
    process.exit(1);
  }
  process.exit(0);
}
process.on('SIGINT', () => { void shutdown(); });
process.on('SIGTERM', () => { void shutdown(); });
process.on('SIGHUP', () => { void shutdown(); });

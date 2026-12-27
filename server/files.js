// Small file helpers shared by the list of rooms and the rooms themselves.
const READ_TRIES = 5;
const READ_PAUSE_MS = 100;

const pause = (ms) => new Promise((r) => setTimeout(r, ms));

// Runs a read, again after a short pause when it fails: the disk may only have hiccuped. Returns null when there is
// nothing at that path, and throws the last error when it cannot be read.
export async function readPatiently(read) {
  for (let attempt = 1; ; attempt++) {
    try {
      return await read();
    } catch (err) {
      if (err?.code === 'ENOENT') return null;
      if (attempt >= READ_TRIES) throw err;
      await pause(READ_PAUSE_MS);
    }
  }
}

// Some systems cannot sync a folder; that is no failure. Windows refuses it when opening or when syncing, some file
// systems elsewhere when syncing.
const WINDOWS_REFUSALS = ['EPERM', 'EACCES', 'EISDIR'];
const SYNC_REFUSALS = ['EINVAL', 'ENOTSUP'];

// Makes renames in a folder survive a power cut. A failure is logged, but never undoes what is already in place.
export async function fsyncDir(fsp, dir, log, platform = process.platform) {
  let refusals = platform === 'win32' ? WINDOWS_REFUSALS : [];
  try {
    const handle = await fsp.open(dir, 'r');
    try {
      refusals = [...refusals, ...SYNC_REFUSALS];
      await handle.sync();
    } finally {
      await handle.close();
    }
  } catch (err) {
    if (!refusals.includes(err?.code)) log('sync', `não consegui confirmar a gravação de uma pasta: ${err?.message || err}`);
  }
}

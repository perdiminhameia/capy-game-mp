// What the public start page is made of (docs/PUBLIC.md, HTTP): one hash over all files, and every module that main.js needs.
// Read once: files edited while the server runs would be kept by phones under the old hash. Releases never change (deploy/update.sh).
import path from 'node:path';
import { createHash } from 'node:crypto';

export async function assets(clientDir, sharedDir, fs) {
  const hash = createHash('sha256');
  const files = new Map();
  async function walk(root, prefix, dir = '') {
    for (const entry of (await fs.readdir(path.join(root, dir), { withFileTypes: true })).sort((a, b) => a.name < b.name ? -1 : a.name > b.name ? 1 : 0)) {
      const name = path.posix.join(dir, entry.name);
      if (entry.isDirectory()) await walk(root, prefix, name);
      else if (entry.isFile()) {
        const data = await fs.readFile(path.join(root, name));
        const url = `/${prefix}${name}`;
        hash.update(`${Buffer.byteLength(url)}:${url}:${data.length}:`).update(data);
        files.set(url, data);
      }
    }
  }
  await walk(clientDir, '');
  await walk(sharedDir, 'shared/');
  const version = hash.digest('hex').slice(0, 16);
  // Follows static imports by looking at the text; one it misses is still loaded, only later.
  const modules = new Set();
  function visit(url) {
    if (modules.has(url) || !files.has(url)) return;
    modules.add(url);
    const text = files.get(url).toString('utf8');
    const imports = /(?:\bfrom\s*|\bimport\s*)(['"])([^'"]+)\1/g;
    for (const match of text.matchAll(imports)) {
      let spec = match[2];
      if (spec === 'three') spec = '/vendor/three.min.js';
      else if (spec.startsWith('three/addons/')) spec = '/vendor/addons/' + spec.slice(13);
      else if (spec.startsWith('.')) spec = path.posix.resolve(path.posix.dirname(url), spec);
      else if (!spec.startsWith('/')) continue;
      visit(spec);
    }
  }
  visit('/main.js');
  return { version, modules: [...modules].sort() };
}

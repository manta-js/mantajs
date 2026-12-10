import { readdir, readFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
const root = fileURLToPath(new URL('../', import.meta.url));
async function check(dir) {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const target = path.join(dir, entry.name);
    if (entry.isDirectory() && !['templates','vendor','node_modules'].includes(entry.name)) await check(target);
    else if (entry.name.endsWith('.mjs')) {
      const result = spawnSync(process.execPath, ['--check', target], { stdio: 'inherit' });
      if (result.status !== 0) throw new Error(`Invalid JavaScript: ${target}`);
    } else if (entry.name.endsWith('.json') && !entry.name.startsWith('tsconfig')) JSON.parse(await readFile(target, 'utf8'));
  }
}
await check(root);
console.log('JavaScript syntax and JSON checks passed.');

import { existsSync } from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const cwd = fileURLToPath(new URL('../', import.meta.url));
const environment = Object.fromEntries(Object.entries(process.env).filter(([key]) => !/^(?:DATABASE_URL|REDIS_URL|BANK_TRANSFER_.*|COMMERCE_MODE|MANTA_.*|STARTER_.*|JWT_SECRET|COOKIE_SECRET|PORT|FRONTEND_PORT|STORE_CORS|ADMIN_CORS|AUTH_CORS|MEDUSA_.*)$/.test(key)));
const children = [];
let stopping = false;
function stop(signal = 'SIGTERM') {
  if (stopping) return;
  stopping = true;
  for (const child of children) {
    // npm may spawn a shell and a server; stop the whole local process group.
    try { if (process.platform !== 'win32') process.kill(-child.pid, signal); else child.kill(signal); } catch {}
  }
  setTimeout(() => {
    for (const child of children) {
      try { if (process.platform !== 'win32') process.kill(-child.pid, 'SIGKILL'); else child.kill('SIGKILL'); } catch {}
    }
  }, 3000);
}
const storefront=existsSync(path.join(cwd,'apps/storefront/package.json'));
for (const workspace of ['apps/backend', ...(storefront?['apps/storefront']:[])]) {
  const child = spawn(process.platform === 'win32' ? 'npm.cmd' : 'npm', ['run', 'dev', '--workspace', workspace], {cwd, env:environment, stdio:'inherit', detached:process.platform !== 'win32'});
  children.push(child);
  child.on('error', () => {process.exitCode = 1; stop();});
  child.on('exit', (code) => {if (!stopping) {process.exitCode = code || 1; stop();}});
}
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => {process.exitCode = signal === 'SIGINT' ? 130 : 143; stop(signal);});
console.log(`${storefront?'Storefront http://localhost:8000 · ':''}Backend http://localhost:9000 · Admin http://localhost:9000/app`);

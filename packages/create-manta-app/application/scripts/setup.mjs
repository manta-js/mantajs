import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { parseEnv } from 'node:util';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
export function setupPlan(project) {
  if (!['mixed', 'b2b'].includes(project.mode)) throw new Error('Choose b2b or mixed in manta.project.json');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(project.adminEmail || '')) throw new Error('Set a valid adminEmail in manta.project.json');
  return [
    ['db:migrate'],
    ['exec', './src/scripts/bootstrap-demo.ts'],
    ['exec', './src/scripts/seed-manta.ts'],
    ['exec', './src/scripts/seed-starter-demo.ts'],
    ['user', '--email', project.adminEmail, '--invite'],
  ];
}
export function writeStorefrontEnv(project, manifest, { file, env = process.env } = {}) {
  for (const key of ['publishable_key', 'region_id', 'sales_channel_id']) {
    if (typeof manifest[key] !== 'string' || /[\r\n\0]/.test(manifest[key]) || !manifest[key]) throw new Error(`Missing or invalid demo manifest ${key}`);
  }
  if (existsSync(file)) return false;
  const values = {
    MEDUSA_BACKEND_URL: env.STARTER_BACKEND_URL || 'http://localhost:9000',
    MANTA_PUBLIC_ORIGIN: env.STARTER_STOREFRONT_URL || 'http://localhost:8000',
    NEXT_PUBLIC_MEDUSA_PUBLISHABLE_KEY: manifest.publishable_key,
    MEDUSA_REGION_ID: manifest.region_id,
    MEDUSA_SALES_CHANNEL_ID: manifest.sales_channel_id,
    MANTA_COMMERCE_MODE: project.mode,
    MANTA_COOKIE_SECRET: randomBytes(48).toString('base64url'),
    MANTA_COOKIE_SECURE: 'false',
  };
  for (const key of ['MEDUSA_BACKEND_URL', 'MANTA_PUBLIC_ORIGIN']) {
    const url = new URL(values[key]);
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.search || url.hash) throw new Error(`${key} must be an HTTP(S) URL without credentials, query or fragment`);
  }
  writeFileSync(file, Object.entries(values).map(([key, value]) => `${key}=${JSON.stringify(value)}`).join('\n') + '\n', {mode:0o600, flag:'wx'});
  return true;
}
export function setup({ run = execFileSync, rootDir = root, environment = process.env } = {}) {
  const project = JSON.parse(readFileSync(path.join(rootDir, 'manta.project.json'), 'utf8'));
  const plan = setupPlan(project);
  const backend = path.join(rootDir, 'apps/backend');
  const fileEnv = existsSync(path.join(backend, '.env')) ? parseEnv(readFileSync(path.join(backend, '.env'), 'utf8')) : {};
  const inherited = Object.fromEntries(Object.entries(environment).filter(([key]) => !/^(?:DATABASE_URL|REDIS_URL|BANK_TRANSFER_.*|COMMERCE_MODE|MANTA_.*|STARTER_.*|JWT_SECRET|COOKIE_SECRET|PORT|FRONTEND_PORT|STORE_CORS|ADMIN_CORS|AUTH_CORS|MEDUSA_.*)$/.test(key)));
  const baseEnv = {...inherited, ...fileEnv};
  if (environment.NODE_ENV === 'production' || fileEnv.NODE_ENV === 'production') throw new Error('Demo setup is unavailable in production');
  if (!baseEnv.DATABASE_URL) throw new Error('Set apps/backend/.env DATABASE_URL to a dedicated PostgreSQL database');
  const env = {...baseEnv, STARTER_DEMO_SEED:'1', MANTA_PROFILE:project.mode,
    COMMERCE_MODE: project.mode === 'b2b' ? 'b2b_only' : 'mixed',
    STARTER_BACKEND_URL:baseEnv.STARTER_BACKEND_URL || 'http://localhost:9000'};
  for (const args of plan) {
    // Use the workspace-local CLI; npm exec could download a missing binary.
    const binary = path.join(rootDir, 'node_modules', '.bin', process.platform === 'win32' ? 'medusa.cmd' : 'medusa');
    const local = path.join(backend, 'node_modules', '.bin', process.platform === 'win32' ? 'medusa.cmd' : 'medusa');
    if (args[0] === 'user') {
      if (existsSync(path.join(backend, '.starter/admin-invitation.txt'))) continue;
      const output = run(existsSync(local) ? local : binary, args, {cwd:backend, env, stdio:['ignore', 'pipe', 'pipe']});
      mkdirSync(path.join(backend, '.starter'), {recursive:true, mode:0o700});
      const token = String(output).match(/Invite token:\s*(\S+)/)?.[1];
      if (!token) throw new Error('The native CLI did not return an invitation token');
      const invite = new URL('/app/invite', env.STARTER_BACKEND_URL);
      if (!['http:', 'https:'].includes(invite.protocol) || invite.username || invite.password) throw new Error('Invalid backend invitation origin');
      invite.searchParams.set('token', token);
      writeFileSync(path.join(backend, '.starter/admin-invitation.txt'), `${invite}\n`, {mode:0o600});
    } else run(existsSync(local) ? local : binary, args, {cwd:backend, env, stdio:'inherit'});
  }
  if (project.storefront !== false && existsSync(path.join(rootDir, 'apps/storefront'))) {
  const manifest = JSON.parse(readFileSync(path.join(backend, '.starter/demo-manifest.json'), 'utf8'));
  const created = writeStorefrontEnv(project, manifest, {file:path.join(rootDir, 'apps/storefront/.env.local'), env});
  console.log(created ? 'Storefront configured from the real Medusa seed.' : 'Existing apps/storefront/.env.local preserved; compare it with apps/backend/.starter/demo-manifest.json.');
  }
  console.log('Setup complete. Run npm run dev. Read apps/backend/.starter/admin-invitation.txt for the native Admin invitation.');
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { setup(); } catch { console.error('Manta setup failed. Project and database preserved. Check configuration and rerun npm run setup.'); process.exitCode = 1; }
}

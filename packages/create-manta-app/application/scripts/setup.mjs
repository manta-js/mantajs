import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync, mkdirSync, chmodSync, lstatSync, renameSync, unlinkSync } from 'node:fs';
import path from 'node:path';
import { parseEnv } from 'node:util';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
function invitationOrigin(value) {
  let url;
  try { if (typeof value !== 'string' || /[\s\0]/.test(value)) throw new Error(); url = new URL(value); } catch { throw new Error('Invalid backend invitation origin'); }
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.pathname !== '/' || url.search || url.hash) throw new Error('Invalid backend invitation origin');
  return url;
}
function validInvitation(value, origin) {
  try {
    if (/[\s\0]/.test(value.trim())) return false;
    const url = new URL(value.trim());
    const token = url.searchParams.get('token');
    return url.origin === origin.origin && !url.username && !url.password && url.pathname === '/app/invite' && !url.hash &&
      [...url.searchParams.keys()].length === 1 && typeof token === 'string' && /^[A-Za-z0-9._~-]+$/.test(token);
  } catch { return false; }
}
function writePrivate(file, content) {
  const temporary = `${file}.${randomBytes(8).toString('hex')}.tmp`;
  try {
    writeFileSync(temporary, content, {mode:0o600, flag:'wx'});
    renameSync(temporary, file);
  } finally { if (existsSync(temporary)) unlinkSync(temporary); }
}
export function setupPlan(project) {
  if (!['mixed', 'b2b'].includes(project.mode)) throw new Error('Choose b2b or mixed in manta.project.json');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(project.adminEmail || '')) throw new Error('Set a valid adminEmail in manta.project.json');
  return [
    ['db:migrate'],
    ['exec', './src/scripts/bootstrap-demo.ts'],
    ['exec', './src/scripts/seed-manta.ts'],
    ['exec', './src/scripts/seed-starter-demo.ts'],
    ['exec', './src/scripts/reconcile-admin-access.ts'],
  ];
}
export function writeStorefrontEnv(project, manifest, { file, env = process.env } = {}) {
  for (const key of ['publishable_key', 'region_id', 'sales_channel_id']) {
    if (typeof manifest[key] !== 'string' || /[\r\n\0]/.test(manifest[key]) || !manifest[key]) throw new Error(`Missing or invalid demo manifest ${key}`);
  }
  if (existsSync(file)) return false;
  const activeStripe=project.stripe && Boolean(env.STRIPE_API_KEY || env.STRIPE_WEBHOOK_SECRET || env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY)
  if(activeStripe && !/^pk_test_[A-Za-z0-9]+$/.test(env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY??''))throw new Error('Set NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY for the storefront in test mode');
  const values = {
    ...(activeStripe?{NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY:env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY}:{}),
    MEDUSA_BACKEND_URL: env.STARTER_BACKEND_URL || 'http://localhost:9000',
    MANTA_PUBLIC_ORIGIN: env.STARTER_STOREFRONT_URL || 'http://localhost:8000',
    NEXT_PUBLIC_MEDUSA_PUBLISHABLE_KEY: manifest.publishable_key,
    MEDUSA_REGION_ID: manifest.region_id,
    MEDUSA_SALES_CHANNEL_ID: manifest.sales_channel_id,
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
  // Legacy composition environment is never restored during setup/replay.
  for (const key of Object.keys(baseEnv)) if (/^(?:COMMERCE_MODE|MANTA_(?:PROFILE|COMMERCE_MODE|COMPOSITION|DASHBOARD|QUOTATION|SALES_PROPOSALS|LISTS|APPROVALS|PURCHASE_RULES|COMPANY_CREDIT|BANK_TRANSFER|DOCUMENTS|SALES_REPRESENTATIVE))$/.test(key)) delete baseEnv[key];
  if (environment.NODE_ENV === 'production' || fileEnv.NODE_ENV === 'production') throw new Error('Demo setup is unavailable in production');
  if (!baseEnv.DATABASE_URL) throw new Error('Set apps/backend/.env DATABASE_URL to a dedicated PostgreSQL database');
  const env = {...baseEnv, STARTER_DEMO_SEED:'1',
    STARTER_BACKEND_URL:baseEnv.STARTER_BACKEND_URL || 'http://localhost:9000'};
  const origin = invitationOrigin(env.STARTER_BACKEND_URL);
  for (const args of plan) {
    // Use the workspace-local CLI; npm exec could download a missing binary.
    const binary = path.join(rootDir, 'node_modules', '.bin', process.platform === 'win32' ? 'medusa.cmd' : 'medusa');
    const local = path.join(backend, 'node_modules', '.bin', process.platform === 'win32' ? 'medusa.cmd' : 'medusa');
    if (args[1]?.endsWith('/reconcile-admin-access.ts')) {
      const directory = path.join(backend, '.starter');
      mkdirSync(directory, {recursive:true, mode:0o700});
      if (!lstatSync(directory).isDirectory() || lstatSync(directory).isSymbolicLink()) throw new Error('Unsafe Admin invitation directory');
      chmodSync(directory, 0o700);
      const file = path.join(directory, 'admin-invitation.txt');
      let previousUrl = null;
      if (existsSync(file)) {
        if (!lstatSync(file).isFile() || lstatSync(file).isSymbolicLink()) throw new Error('Unsafe Admin invitation file');
        chmodSync(file, 0o600);
        const candidate = readFileSync(file, 'utf8');
        if (validInvitation(candidate, origin)) previousUrl = candidate.trim();
      }
      const requestId = randomBytes(32).toString('hex');
      const input = path.join(directory, 'admin-access-request.json');
      const resultFile = path.join(directory, 'admin-access.json');
      for (const artifact of [input, resultFile]) {
        if (existsSync(artifact) && (!lstatSync(artifact).isFile() || lstatSync(artifact).isSymbolicLink())) throw new Error('Unsafe Admin access file');
        if (existsSync(artifact)) chmodSync(artifact, 0o600);
      }
      writePrivate(input, JSON.stringify({version:1,requestId,email:project.adminEmail,backendOrigin:origin.origin,previousUrl}));
      try {
        run(existsSync(local) ? local : binary, args, {cwd:backend, env:{...env,MANTA_ADMIN_ACCESS_INPUT:input}, stdio:['ignore', 'pipe', 'pipe']});
        const result = JSON.parse(readFileSync(resultFile, 'utf8'));
        let valid = false;
        if (result.kind === 'invite') valid = typeof result.url === 'string' && validInvitation(result.url, origin);
        if (result.kind === 'login') valid = result.url === new URL('/app/login', origin).href;
        if (result.version !== 1 || result.requestId !== requestId || result.email !== project.adminEmail || !valid) throw new Error('Invalid native Admin access result');
        chmodSync(resultFile, 0o600);
        if (result.kind === 'invite') {
          if (previousUrl === result.url) chmodSync(file, 0o600);
          else writePrivate(file, `${result.url}\n`);
        } else if (existsSync(file)) unlinkSync(file);
      } finally { if (existsSync(input)) unlinkSync(input); }
    } else run(existsSync(local) ? local : binary, args, {cwd:backend, env, stdio:['ignore', 'pipe', 'pipe']});
  }
  if (project.storefront !== false && existsSync(path.join(rootDir, 'apps/storefront'))) {
  const manifest = JSON.parse(readFileSync(path.join(backend, '.starter/demo-manifest.json'), 'utf8'));
  const created = writeStorefrontEnv(project, manifest, {file:path.join(rootDir, 'apps/storefront/.env.local'), env});
  console.log(created ? 'Storefront configured from the real Medusa seed.' : 'Existing apps/storefront/.env.local preserved; compare it with apps/backend/.starter/demo-manifest.json.');
  }
  console.log('Setup complete. Run npm run dev. Merchant access: apps/backend/.starter/admin-access.json.');
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { setup(); } catch (error) {
    let diagnostic = '';
    try {
      const parent = path.join(root, '.starter');
      mkdirSync(parent, {recursive:true, mode:0o700});
      if (!lstatSync(parent).isDirectory() || lstatSync(parent).isSymbolicLink()) throw new Error('Unsafe diagnostic directory');
      chmodSync(parent, 0o700);
      const directory = path.join(parent, 'cli-logs');
      mkdirSync(directory, {recursive:true, mode:0o700});
      if (!lstatSync(directory).isDirectory() || lstatSync(directory).isSymbolicLink()) throw new Error('Unsafe diagnostic directory');
      chmodSync(directory, 0o700);
      const file = path.join(directory, `setup-${Date.now()}-${randomBytes(8).toString('hex')}.log`);
      writeFileSync(file, [error?.stack || String(error), error?.stdout?.toString() || '', error?.stderr?.toString() || ''].join('\n'), {mode:0o600, flag:'wx'});
      diagnostic = ` Private diagnostic: ${file}`;
    } catch { /* A diagnostic write failure must not expose the original cause. */ }
    console.error(`Manta setup failed. Project and database preserved. Check configuration and rerun npm run setup.${diagnostic}`);
    process.exitCode = 1;
  }
}

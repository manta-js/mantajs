import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, statSync, rmSync, copyFileSync, readdirSync, symlinkSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { setup } from '../application/scripts/setup.mjs';

function fixture(t, invitation, origin = 'http://localhost:9000') {
  const rootDir = mkdtempSync(path.join(tmpdir(), 'manta-setup-recovery-'));
  t.after(() => rmSync(rootDir, { recursive: true, force: true }));
  const backend = path.join(rootDir, 'apps/backend');
  mkdirSync(path.join(backend, '.starter'), { recursive: true });
  writeFileSync(path.join(rootDir, 'manta.project.json'), JSON.stringify({mode:'b2b',adminEmail:'admin@example.test',storefront:false}));
  writeFileSync(path.join(backend, '.env'), `DATABASE_URL=postgres://fixture:private@localhost/test\nSTARTER_BACKEND_URL=${JSON.stringify(origin)}\n`);
  const file = path.join(backend, '.starter/admin-invitation.txt');
  if (invitation !== undefined) writeFileSync(file, invitation, {mode:0o644});
  const calls = [];
  const run = (_binary, args, options) => {
    calls.push(args);
    if (args[1]?.endsWith('reconcile-admin-access.ts')) {
      const request = JSON.parse(readFileSync(options.env.MANTA_ADMIN_ACCESS_INPUT, 'utf8'));
      const result = {version:1,requestId:request.requestId,email:request.email,kind:'invite',url:request.previousUrl || `${origin}/app/invite?token=native.token.signature`};
      writeFileSync(path.join(backend,'.starter/admin-access.json'), JSON.stringify(result), {mode:0o600});
    }
    return Buffer.from('Invite token: native.token.signature\n');
  };
  return {rootDir,file,calls,run,environment:{}};
}
for (const invitation of [undefined, '', 'not a URL', 'http://evil.test/app/invite?token=old', 'http://localhost:9000/wrong?token=old', 'http://localhost:9000/app/invite?token=']) {
  test(`recovers missing or invalid invitation ${JSON.stringify(invitation)} and preserves the recovered link on replay`, t => {
    const f = fixture(t, invitation);
    setup(f); setup(f);
    assert.equal(f.calls.filter(args => args[1]?.endsWith('reconcile-admin-access.ts')).length, 2);
    assert.equal(readFileSync(f.file, 'utf8'), 'http://localhost:9000/app/invite?token=native.token.signature\n');
    assert.equal(statSync(f.file).mode & 0o777, 0o600);
  });
}
test('preserves an existing matching invitation without rotating its token, and restricts permissions', t => {
  const invitation = 'http://localhost:9000/app/invite?token=existing.token.value\n';
  const f = fixture(t, invitation);
  setup(f);
  assert.equal(f.calls.filter(args => args[1]?.endsWith('reconcile-admin-access.ts')).length, 1);
  assert.equal(readFileSync(f.file, 'utf8'), invitation);
  assert.equal(statSync(f.file).mode & 0o777, 0o600);
});
for (const origin of ['http://name:secret@localhost:9000', 'http://localhost:9000/path', 'http://localhost:9000/?secret=hidden', 'http://localhost:9000/#fragment']) {
  test(`rejects unsafe backend origin before running any migration: ${origin.replace('secret','redacted')}`, t => {
    const f = fixture(t, undefined, origin);
    assert.throws(() => setup(f), /backend invitation origin/i);
    assert.equal(f.calls.length, 0);
  });
}
test('does not replace the recovery file if the native CLI fails or omits its token', t => {
  for (const run of [() => { throw new Error('native private cause'); }, () => Buffer.from('No token')]) {
    const f = fixture(t, '');
    assert.throws(() => setup({...f,run}));
    assert.equal(readFileSync(f.file,'utf8'), '');
  }
});
test('rejects native token output containing URL control characters', t => {
  const f = fixture(t);
  assert.throws(() => setup({...f,run:() => Buffer.from('Invite token: bad?token=other\n')}), /access|ENOENT/);
});
test('refuses an invitation symlink without modifying its target', t => {
  const f = fixture(t);
  const target = path.join(f.rootDir, 'target');
  writeFileSync(target, 'private'); symlinkSync(target, f.file);
  assert.throws(() => setup(f), /Unsafe Admin invitation file/);
  assert.equal(readFileSync(target,'utf8'), 'private');
});
test('manual setup keeps native failure output private and reports the diagnostic path', t => {
  const f = fixture(t);
  mkdirSync(path.join(f.rootDir, 'scripts'));
  copyFileSync(new URL('../application/scripts/setup.mjs', import.meta.url), path.join(f.rootDir, 'scripts/setup.mjs'));
  const bin = path.join(f.rootDir, 'node_modules/.bin'); mkdirSync(bin, {recursive:true});
  writeFileSync(path.join(bin,'medusa'), `#!${process.execPath}\nconsole.log('postgres://fixture:PRIVATE_PASSWORD@localhost/db'); console.error('PRIVATE_NATIVE_CAUSE token=PRIVATE_TOKEN'); process.exit(1);`, {mode:0o700});
  const result = spawnSync(process.execPath, ['scripts/setup.mjs'], {cwd:f.rootDir,env:{PATH:process.env.PATH},encoding:'utf8'});
  assert.equal(result.status, 1);
  assert.doesNotMatch(result.stdout + result.stderr, /PRIVATE_PASSWORD|PRIVATE_NATIVE_CAUSE|PRIVATE_TOKEN/);
  assert.match(result.stderr, /Private diagnostic:/);
  const logs = path.join(f.rootDir,'.starter/cli-logs');
  const files = readdirSync(logs); assert.equal(files.length, 1);
  const log = path.join(logs, files[0]);
  assert.match(readFileSync(log,'utf8'), /PRIVATE_NATIVE_CAUSE/);
  assert.equal(statSync(log).mode & 0o777, 0o600);
  assert.equal(statSync(logs).mode & 0o777, 0o700);
});

test('native existing-account login removes a stale invitation and persists private merchant access', t => {
  const f = fixture(t, 'http://localhost:9000/app/invite?token=stale');
  const run = (_binary,args,options) => {
    if(args[1]?.endsWith('reconcile-admin-access.ts')) {
      const request=JSON.parse(readFileSync(options.env.MANTA_ADMIN_ACCESS_INPUT,'utf8'));
      writeFileSync(path.join(f.rootDir,'apps/backend/.starter/admin-access.json'),JSON.stringify({version:1,requestId:request.requestId,email:request.email,kind:'login',url:'http://localhost:9000/app/login'}),{mode:0o600});
    }
  };
  setup({...f,run});
  assert.throws(()=>readFileSync(f.file),/ENOENT/);
  const access=path.join(f.rootDir,'apps/backend/.starter/admin-access.json');
  assert.equal(JSON.parse(readFileSync(access)).kind,'login');assert.equal(statSync(access).mode&0o777,0o600);
});
test('a stale native result cannot turn an interrupted reconciliation into success',t=>{
  const f=fixture(t);
  writeFileSync(path.join(f.rootDir,'apps/backend/.starter/admin-access.json'),JSON.stringify({version:1,requestId:'old',email:'admin@example.test',kind:'login',url:'http://localhost:9000/app/login'}));
  assert.throws(()=>setup({...f,run:()=>{}}),/Invalid native Admin access result/);
});

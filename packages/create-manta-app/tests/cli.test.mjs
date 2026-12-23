import {installationFixture} from './installation-fixture.mjs';
import { test } from 'node:test';
import {createHash} from 'node:crypto';
import {versions,selectedVersions} from '../src/project.mjs';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, cp, writeFile, readFile, lstat, symlink, readdir, rm } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
const bin = new URL('../bin/create-manta-app.mjs', import.meta.url).pathname;
async function fixture() {
  const cwd = await mkdtemp(path.join(tmpdir(), 'manta-cli-'));
  const template = path.join(cwd, 'template');
  for(const name of ['src','bin','package.json','application/scripts/connect-docs.mjs'])await cp(new URL(`../${name}`,import.meta.url),path.join(cwd,'.creator',name),{recursive:true});
  for (const dir of ['apps/backend', 'apps/storefront', 'scripts']) await mkdir(path.join(template, dir), {recursive:true});
  await writeFile(path.join(template, 'package.json'), JSON.stringify({name:'carbon',private:true,workspaces:['apps/backend','apps/storefront'],scripts:{setup:'node scripts/setup.mjs',dev:'node scripts/dev.mjs'}}));
  await writeFile(path.join(template, 'apps/backend/package.json'), JSON.stringify({name:'backend',dependencies:{'@mantajs/core':versions.core,'@mantajs/dashboard':versions.dashboard}}));
  await writeFile(path.join(template, 'apps/storefront/package.json'), JSON.stringify({name:'storefront'}));
  await writeFile(path.join(template, 'apps/storefront/next.config.ts'), 'export default withManta({ /* BEGIN MANTA CONFIG */ /* END MANTA CONFIG */ })');
  await cp(new URL('../application/apps/backend/medusa-config.ts',import.meta.url),path.join(template,'apps/backend/medusa-config.ts'));
  await writeFile(path.join(template,'compose.yaml'),'name: ${MANTA_PROJECT_ID}\nservices:\n  postgres:\n    image: postgres:17-alpine\n  redis:\n    image: redis:7-alpine\n');
  for(const profile of ['core','sales-desk-approvals'])await installationFixture(template,path.join(cwd,'.creator/vendor'),profile);
  return {cwd, template};
}
function cli(cwd, args, extra={}) {
  if(!args.includes('--database'))args=[...args,'--database','docker'];
  return spawnSync(process.execPath,[existsSync(path.join(cwd,'.creator/bin/create-manta-app.mjs'))?path.join(cwd,'.creator/bin/create-manta-app.mjs'):bin,...args],{cwd,encoding:'utf8',env:{...process.env,DATABASE_URL:'',...extra},timeout:15000});
}
test('help and version work without template or network',async()=>{
  assert.equal(cli(tmpdir(),['--help']).status,0);
  const manifest=JSON.parse(await readFile(new URL('../package.json',import.meta.url),'utf8'));
  assert.equal(cli(tmpdir(),['--version']).stdout.trim(),manifest.version);
});
test('dry run needs no template and never writes or echoes database credentials',async()=>{
  const {cwd}=await fixture();
  const r=cli(cwd,['shop','--dry-run','--yes','--database','external'],{DATABASE_URL:'postgres://secret:private@localhost/db'});
  assert.equal(r.status,0,r.stderr); assert.doesNotMatch(r.stdout+r.stderr,/secret|private/);
  assert.ok(!(await readdir(cwd)).includes('shop'));
});
for(const mode of ['mixed','b2b']) test(`generates whole ${mode} project with private env and correct deps`,async()=>{
  const {cwd,template}=await fixture();
  const r=cli(cwd,['shop','--mode',mode,'--template-dir',template,'--no-install','--yes']);
  assert.equal(r.status,0,r.stderr);
  const root=path.join(cwd,'shop');
  const project=JSON.parse(await readFile(path.join(root,'manta.project.json')));
  assert.equal(project.mode,mode);assert.equal(project.databaseName,'manta');
  const deps=JSON.parse(await readFile(path.join(root,'apps/backend/package.json'))).dependencies;
  assert.equal(Boolean(deps['@mantajs/core']),true);
  assert.equal((await lstat(path.join(root,'apps/backend/.env'))).mode & 0o777,0o600);
  assert.match(await readFile(path.join(root,'compose.yaml'),'utf8'),/postgres:17-alpine/);
  assert.doesNotMatch(r.stdout,/POSTGRES_PASSWORD|postgres:\/\//);
});
test('rejects invalid options, unsafe names and pre-existing targets including symlink',async()=>{
  const {cwd,template}=await fixture();
  for(const args of [['../oops'],['shop','--mode','evil'],['shop','--wat'],['shop','--db-port','9000']]) {
    assert.notEqual(cli(cwd,[...args,'--no-install','--yes','--template-dir',template]).status,0);
  }
  await mkdir(path.join(cwd,'exists')); await symlink('exists',path.join(cwd,'link'));
  for(const name of ['exists','link']) assert.notEqual(cli(cwd,[name,'--no-install','--yes','--template-dir',template]).status,0);
});
test('missing template and missing external database leave no project',async()=>{
  const {cwd}=await fixture();
  for(const args of [['shop','--template-dir',path.join(cwd,'absent')],['shop','--database','external']]) {
    const r=cli(cwd,[...args,'--yes']); assert.notEqual(r.status,0); assert.ok(!(await readdir(cwd)).includes('shop'));
  }
});
test('local candidates are copied and referenced relatively, not from the source directory',async()=>{
  const {cwd,template}=await fixture(); const archives=path.join(cwd,'archives'); await mkdir(archives);
  for(const name of Object.entries(selectedVersions({composition:'sales-desk-approvals'})).map(([name,version])=>`mantajs-${name}-${version}.tgz`)) await writeFile(path.join(archives,name),'fixture');
  await mkdir(path.join(template,'vendor'));await writeFile(path.join(template,'vendor/retired-approvals.tgz'),'old');
  const r=cli(cwd,['shop','--template-dir',template,'--packages-dir',archives,'--no-install','--yes']);
  assert.equal(r.status,0,r.stderr);
  const pkg=JSON.parse(await readFile(path.join(cwd,'shop/apps/backend/package.json')));
  assert.equal(pkg.dependencies['@mantajs/core'],`file:../../vendor/mantajs-core-${versions.core}.tgz`);
  assert.doesNotMatch(JSON.stringify(pkg),new RegExp(archives));
  assert.deepEqual((await readdir(path.join(cwd,'shop/vendor'))).sort(),Object.entries(selectedVersions({composition:'sales-desk-approvals'})).map(([name,version])=>`mantajs-${name}-${version}.tgz`).sort());
});
async function processes(cwd, fail='') {
  const commands=path.join(cwd,'commands');await mkdir(commands);
  for(const command of ['npm','docker']) {
    const source=`#!${process.execPath}\nimport {appendFileSync} from 'node:fs';\nconst args=process.argv.slice(2);appendFileSync(process.env.TRACE,JSON.stringify({command:${JSON.stringify(command)},args,cwd:process.cwd()})+'\\n');\nconsole.log('postgres://never:expose@localhost/db');\nif(args.join(' ')===process.env.FAIL_STAGE)process.exit(1);\n`;
    await writeFile(path.join(commands,command),source,{mode:0o755});
    // Extensionless executable is CJS under a temporary directory.
    await writeFile(path.join(commands,'package.json'),' {"type":"module"} ');
  }
  return {PATH:commands+path.delimiter+process.env.PATH,TRACE:path.join(cwd,'trace'),FAIL_STAGE:fail};
}
test('orchestrates install, PostgreSQL, setup then dev and does not expose setup output',async()=>{
  const {cwd,template}=await fixture(); const env=await processes(cwd);
  const r=cli(cwd,['shop','--template-dir',template,'--yes','--no-start'],env);
  assert.equal(r.status,0,r.stderr);assert.match(r.stdout,/Manta setup complete/);
  assert.doesNotMatch(r.stdout+r.stderr,/never:expose/);
  const calls=(await readFile(env.TRACE,'utf8')).trim().split('\n').map(JSON.parse);
  assert.deepEqual(calls.map(x=>[x.command,x.args]),[
    ['npm',['--version']],...Object.entries(selectedVersions({composition:'sales-desk-approvals'})).map(([name,version])=>['npm',['view',`@mantajs/${name}@${version}`,'version']]),['docker',['compose','version']],['npm',['ci','--no-audit','--no-fund']],['docker',['compose','up','-d','--wait']],['npm',['run','setup']]
  ]);
});
test('failed setup retains project, stops before dev and reports failure without secret',async()=>{
  const {cwd,template}=await fixture(); const env=await processes(cwd,'run setup');
  const r=cli(cwd,['shop','--template-dir',template,'--yes'],env);
  assert.notEqual(r.status,0); assert.match(r.stderr,/Database setup failed/);
  assert.doesNotMatch(r.stdout+r.stderr,/Setup complete|never:expose/);
  assert.ok(await lstat(path.join(cwd,'shop/apps/backend/.env')));
  assert.doesNotMatch(await readFile(env.TRACE,'utf8'),/run","dev/);
});
test('missing Docker fails before generation; skip-db never starts Docker or setup',async()=>{
  const {cwd,template}=await fixture();const env=await processes(cwd,'compose version');
  const failure=cli(cwd,['shop','--template-dir',template,'--yes'],env);
  assert.notEqual(failure.status,0);assert.ok(!(await readdir(cwd)).includes('shop'));
  await writeFile(env.TRACE,'');
  const skipped=cli(cwd,['shop','--template-dir',template,'--yes','--skip-db'],env);
  assert.equal(skipped.status,0,skipped.stderr);
  assert.doesNotMatch(await readFile(env.TRACE,'utf8'),/docker|setup/);
});
test('project subprocesses cannot inherit an unrelated database or commerce configuration',async()=>{
  const {cwd,template}=await fixture(); const env=await processes(cwd);
  const npm=path.join(cwd,'commands/npm');
  await writeFile(npm,`#!${process.execPath}\nimport {appendFileSync} from 'node:fs';\nappendFileSync(process.env.TRACE,JSON.stringify({args:process.argv.slice(2),database:process.env.DATABASE_URL,mode:process.env.COMMERCE_MODE,profile:process.env.MANTA_PROFILE})+'\\n');\n`);
  const r=cli(cwd,['shop','--template-dir',template,'--database','docker','--yes','--no-start'],{...env,DATABASE_URL:'postgres://unrelated:secret@remote/production',COMMERCE_MODE:'b2b_only',MANTA_PROFILE:'b2b',REDIS_URL:'redis://unrelated-production:6379'});
  assert.equal(r.status,0,r.stderr);
  const calls=(await readFile(env.TRACE,'utf8')).trim().split('\n').map(JSON.parse);
  for(const call of calls.filter(x=>['ci','run'].includes(x.args?.[0]))) {
    assert.equal(call.database,undefined);assert.equal(call.mode,undefined);assert.equal(call.profile,undefined);
  }
  const contents=await readFile(path.join(cwd,'shop/apps/backend/.env'),'utf8');
  assert.match(contents,/127\.0\.0\.1:5433\/manta/);assert.doesNotMatch(contents,/unrelated/);assert.match(contents,/REDIS_URL="redis:\/\/127\.0\.0\.1:6379"/);
});
test('rejects starter symlinks before reserving destination',async()=>{
  const {cwd,template}=await fixture();await symlink('/etc',path.join(template,'escape'));
  const r=cli(cwd,['shop','--template-dir',template,'--no-install','--yes']);
  assert.notEqual(r.status,0);assert.ok(!(await readdir(cwd)).includes('shop'));
});
test('interrupt forcibly stops a noncooperative install and preserves generated files',async()=>{
  const {spawn}=await import('node:child_process');
  const {setTimeout:pause}=await import('node:timers/promises');
  const {cwd,template}=await fixture();const env=await processes(cwd);
  await writeFile(path.join(cwd,'commands/npm'),`#!${process.execPath}\nimport {writeFileSync} from 'node:fs';\nif(process.argv[2]==='ci'){writeFileSync(process.env.TRACE,'install started');process.on('SIGTERM',()=>{});process.on('SIGINT',()=>{});setInterval(()=>{},1000);}\n`);
  const child=spawn(process.execPath,[path.join(cwd,'.creator/bin/create-manta-app.mjs'),'shop','--template-dir',template,'--yes','--skip-db'],{cwd,env:{...process.env,...env,DATABASE_URL:''},stdio:'ignore'});
  const exited=new Promise(resolve=>child.once('exit',resolve));
  try {
    let started=false;
    for(let i=0;i<60;i++) {try {started=(await readFile(env.TRACE,'utf8'))==='install started';} catch {} if(started)break;await pause(50);}
    assert.ok(started,'install started');child.kill('SIGTERM');
    const result=await Promise.race([exited,pause(5000).then(()=>{throw new Error('CLI ignored interruption');})]);
    assert.notEqual(result,0);assert.ok(await lstat(path.join(cwd,'shop/apps/backend/.env')));
  } finally {child.kill('SIGKILL');}
});
test('Docker ignores inherited Compose/password/port overrides and generated projects have unique container scopes',async()=>{
  const {cwd,template}=await fixture(); const env=await processes(cwd);
  await writeFile(path.join(cwd,'commands/docker'),`#!${process.execPath}\nimport {appendFileSync} from 'node:fs';\nappendFileSync(process.env.TRACE,JSON.stringify({command:'docker',args:process.argv.slice(2),password:process.env.POSTGRES_PASSWORD,port:process.env.POSTGRES_PORT,compose:process.env.COMPOSE_PROJECT_NAME,redisPort:process.env.REDIS_PORT})+'\\n');\n`);
  const r=cli(cwd,['shop','--template-dir',template,'--yes','--no-start'],{...env,POSTGRES_PASSWORD:'wrong',POSTGRES_PORT:'9999',COMPOSE_PROJECT_NAME:'production',REDIS_PORT:'9998'});
  assert.equal(r.status,0,r.stderr);
  const calls=(await readFile(env.TRACE,'utf8')).trim().split('\n').map(JSON.parse);
  const up=calls.find(x=>x.command==='docker' && x.args.includes('up'));
  assert.equal(up.password,undefined);assert.equal(up.port,undefined);assert.equal(up.compose,undefined);assert.equal(up.redisPort,undefined);
  const compose=await readFile(path.join(cwd,'shop/compose.yaml'),'utf8');
  assert.match(await readFile(path.join(cwd,'shop/.env'),'utf8'),/^MANTA_PROJECT_ID=manta-shop-[a-f0-9]{8}\n/);
});
test('production demo setup is refused before any project or process is created',async()=>{
  const {cwd,template}=await fixture();const env=await processes(cwd);
  const r=cli(cwd,['shop','--template-dir',template,'--yes'],{...env,NODE_ENV:'production'});
  assert.notEqual(r.status,0);assert.match(r.stderr,/production/);
  assert.ok(!(await readdir(cwd)).includes('shop'));assert.ok(!(await readdir(cwd)).includes('trace'));
});
test('selects the candidate dependency lock, renames it and uses npm ci',async()=>{
  const {cwd,template}=await fixture();const env=await processes(cwd);const archives=path.join(cwd,'archives');await mkdir(archives);
  for(const name of Object.entries(versions).map(([name,version])=>`mantajs-${name}-${version}.tgz`))await writeFile(path.join(archives,name),'fixture');
  const r=cli(cwd,['shop','--composition','core','--template-dir',template,'--packages-dir',archives,'--skip-db','--yes'],env);
  assert.equal(r.status,0,r.stderr);
  assert.equal(JSON.parse(await readFile(path.join(cwd,'shop/package-lock.json'))).name,'shop');
  const calls=(await readFile(env.TRACE,'utf8')).trim().split('\n').map(JSON.parse);
  assert.ok(calls.some(x=>x.command==='npm' && x.args[0]==='ci'));
});
test('restores packaged gitignore files before exposing the generated application',async()=>{
  const {cwd,template}=await fixture();
  await writeFile(path.join(template,'apps/backend/gitignore'),'.env\n.starter/\n');
  const r=cli(cwd,['shop','--template-dir',template,'--no-install','--yes']);
  assert.equal(r.status,0,r.stderr);
  assert.equal(await readFile(path.join(cwd,'shop/apps/backend/.gitignore'),'utf8'),'.env\n.starter/\n');
  assert.ok(!(await readdir(path.join(cwd,'shop/apps/backend'))).includes('gitignore'));
});

test('Manta only offers B2B or mixed profiles and rejects B2C without writes',async()=>{
  const {cwd,template}=await fixture();
  const r=cli(cwd,['shop','--mode','b2c','--template-dir',template,'--no-install','--yes']);
  assert.notEqual(r.status,0);assert.ok(!(await readdir(cwd)).includes('shop'));
  assert.match(cli(cwd,['--help']).stdout,/b2b\|mixed/);
});

test('native local mode is the default and does not pretend Docker was provisioned',async()=>{
  const {cwd,template}=await fixture();
  const r=spawnSync(process.execPath,[path.join(cwd,'.creator/bin/create-manta-app.mjs'),'shop','--template-dir',template,'--no-install','--yes'],{cwd,encoding:'utf8',env:{...process.env,DATABASE_URL:''}});
  assert.equal(r.status,0,r.stderr);
  const project=JSON.parse(await readFile(path.join(cwd,'shop/manta.project.json')));
  assert.equal(project.database,'local');assert.equal(project.mode,'b2b');
  assert.ok(!(await readdir(path.join(cwd,'shop'))).includes('compose.yaml'));
});
test('explicit Redis connection is private and Docker has its own Redis by default',async()=>{
  const {cwd,template}=await fixture();
  const r=cli(cwd,['shop','--template-dir',template,'--redis-url','redis://merchant:private@cache:6379','--no-install','--yes']);
  assert.equal(r.status,0,r.stderr);assert.doesNotMatch(r.stdout+r.stderr,/merchant:private/);
  assert.match(await readFile(path.join(cwd,'shop/apps/backend/.env'),'utf8'),/REDIS_URL="redis:\/\/merchant:private@cache:6379"/);
});

test('database naming flags cannot silently disagree with Docker or external targets',async()=>{
 const {cwd,template}=await fixture();
 const r=cli(cwd,['shop','--db-name','different','--template-dir',template,'--no-install','--yes']);
 assert.notEqual(r.status,0);assert.match(r.stderr,/local PostgreSQL/);assert.ok(!(await readdir(cwd)).includes('shop'));
});

for(const mode of ['b2b','mixed']) for(const storefront of [true,false]) test(`generates ${mode} with storefront=${storefront}`,async()=>{
  const {cwd,template}=await fixture();
  const r=cli(cwd,['shop','--mode',mode,storefront?'--storefront':'--no-storefront','--template-dir',template,'--no-install','--yes']);
  assert.equal(r.status,0,r.stderr);
  const root=path.join(cwd,'shop');
  const project=JSON.parse(await readFile(path.join(root,'manta.project.json')));
  assert.equal(project.starter,'starter-manta');assert.equal(project.storefront,storefront);
  assert.deepEqual(JSON.parse(await readFile(path.join(root,'package.json'))).workspaces,storefront?['apps/backend','apps/storefront']:['apps/backend']);
  assert.equal(existsSync(path.join(root,'apps/storefront')),storefront);
  assert.equal(existsSync(path.join(root,'.git/HEAD')),true,'generated app is versioned');
  const env=await readFile(path.join(root,'apps/backend/.env'),'utf8');
  if(storefront) assert.match(env,/^MANTA_INVITATION_ACCEPT_URL="http:\/\/localhost:8000\/business-invitation"$/m);
  if(!storefront) {assert.doesNotMatch(env,/MANTA_INVITATION_ACCEPT_URL|STARTER_STOREFRONT_URL|FRONTEND_PORT/);assert.doesNotMatch(r.stdout,/Your boutique/);}
});
test('storefront flags cannot contradict one another',async()=>{
 const {cwd,template}=await fixture();
 assert.notEqual(cli(cwd,['shop','--storefront','--no-storefront','--template-dir',template,'--no-install','--yes']).status,0);
});
async function failingGitAfterDatabase(cwd,{prerequisite=false}={}) {
 const env=await processes(cwd);const pg=path.join(cwd,'.creator/node_modules/pg');await mkdir(pg,{recursive:true});
 await writeFile(path.join(pg,'package.json'),JSON.stringify({name:'pg',type:'module',exports:'./index.mjs'}));
 await writeFile(path.join(pg,'index.mjs'),`import {appendFileSync} from 'node:fs';export default {Client:class {constructor(){}async connect(){}async end(){}escapeIdentifier(value){return '"'+value+'"';}async query(sql){appendFileSync(process.env.TRACE,JSON.stringify({sql})+'\\n');return {rowCount:0};}}};`);
 await writeFile(path.join(cwd,'commands/git'),`#!${process.execPath}\nimport {appendFileSync} from 'node:fs';const args=process.argv.slice(2);appendFileSync(process.env.TRACE,JSON.stringify({git:args})+'\\n');if(args[0]==='--version'){console.log('git version 2.45.0');process.exit(${prerequisite?1:0});}process.exit(1);`,{mode:0o755});
 return {...env,PGPASSWORD:'database-secret'};
}
test('Git prerequisite failure stops before creating a PostgreSQL database',async()=>{
 const {cwd,template}=await fixture();const env=await failingGitAfterDatabase(cwd,{prerequisite:true});
 const r=cli(cwd,['shop','--database','local','--template-dir',template,'--yes','--no-start'],env);
 assert.notEqual(r.status,0);assert.doesNotMatch(await readFile(env.TRACE,'utf8'),/CREATE DATABASE/);
 assert.equal(existsSync(path.join(cwd,'shop')),false);
});
test('Git failure after database creation preserves private configuration and gives a recovery command',async()=>{
 const {cwd,template}=await fixture();const env=await failingGitAfterDatabase(cwd);
 const r=cli(cwd,['shop','--database','local','--template-dir',template,'--yes','--no-start'],env);
 assert.notEqual(r.status,0);assert.match(await readFile(env.TRACE,'utf8'),/CREATE DATABASE/);
 const privateEnv=path.join(cwd,'shop/apps/backend/.env');
 assert.equal(existsSync(privateEnv),true,'database credentials must survive Git failure');
 assert.match(await readFile(privateEnv,'utf8'),/database-secret/);
 assert.equal((await lstat(privateEnv)).mode&0o777,0o600);
 assert.match(r.stderr,/git init/);assert.doesNotMatch(r.stdout+r.stderr,/database-secret/);
});

test('default and explicit Core assemblies install the selected packages without runtime composition flags',async()=>{
 for(const composition of [undefined,'core']){
  const {cwd,template}=await fixture();
  const result=cli(cwd,['shop',...(composition?['--composition',composition]:[]),'--template-dir',template,'--no-install','--yes']);
  assert.equal(result.status,0,result.stderr);
  const root=path.join(cwd,'shop');const pkg=JSON.parse(await readFile(path.join(root,'apps/backend/package.json')));
  assert.deepEqual(Object.keys(pkg.dependencies).filter(name=>name.startsWith('@mantajs/')).sort(),Object.keys(selectedVersions({composition:composition??'sales-desk-approvals'})).map(name=>'@mantajs/'+name).sort());
  const env=await readFile(path.join(root,'apps/backend/.env'),'utf8');
  assert.doesNotMatch(env,/MANTA_COMPOSITION|MANTA_APPROVALS|MANTA_PURCHASE_RULES|MANTA_LISTS|COMMERCE_MODE/);
  assert.doesNotMatch(env,/BANK_TRANSFER_CONTEXT_SECRET|BANK_TRANSFER_INSTRUCTIONS/);
 }
});
test('Forge uses the selected independent template and two commerce modes only',async()=>{
 const {cwd,template}=await fixture();
 const result=cli(cwd,['shop','--starter','forge','--mode','mixed','--template-dir',template,'--no-install','--yes']);
 assert.equal(result.status,0,result.stderr);
 const project=JSON.parse(await readFile(path.join(cwd,'shop/manta.project.json')));assert.equal(project.starter,'starter-forge');assert.equal(project.mode,'mixed');
 assert.notEqual(cli(cwd,['bad','--starter','unknown','--template-dir',template,'--no-install','--yes']).status,0);
});

test('missing extension archive is actionable and stops before database or destination writes',async()=>{
 const {cwd,template}=await fixture();const archives=path.join(cwd,'archives');await mkdir(archives);
 const result=cli(cwd,['shop','--packages-dir',archives,'--template-dir',template,'--yes']);
 assert.notEqual(result.status,0);assert.match(result.stderr,new RegExp(`Missing @mantajs/core@${versions.core.replaceAll('.','\\.')} archive`));assert.equal(existsSync(path.join(cwd,'shop')),false);
})
test('mismatched qualified lock is rejected before creating a local database',async()=>{
 const {cwd,template}=await fixture();const env=await failingGitAfterDatabase(cwd);const archives=path.join(cwd,'archives');await mkdir(archives);
 for(const name of [`mantajs-core-${versions.core}.tgz`,`mantajs-dashboard-${versions.dashboard}.tgz`])await writeFile(path.join(archives,name),'fixture');
 await writeFile(path.join(template,'locks/manta.json'),JSON.stringify({packages:{'apps/backend':{dependencies:{}}}}));
 const result=cli(cwd,['shop','--database','local','--composition','core','--packages-dir',archives,'--template-dir',template,'--yes'],env);
 assert.notEqual(result.status,0);assert.match(result.stderr,/lock does not match/);assert.equal(existsSync(env.TRACE),false);assert.equal(existsSync(path.join(cwd,'shop')),false);
})

test('rebuilt same-version local archives fail integrity preflight before database creation',async()=>{
 const {cwd,template}=await fixture();const env=await failingGitAfterDatabase(cwd),archives=path.join(cwd,'archives');await mkdir(archives);
 const dependencies={};const entries={};
 for(const name of ['core','dashboard']){const version=versions[name],file=`mantajs-${name}-${version}.tgz`;await writeFile(path.join(archives,file),'qualified bytes');dependencies[`@mantajs/${name}`]=`file:../../vendor/${file}`;entries[`node_modules/@mantajs/${name}`]={version,resolved:`file:vendor/${file}`,integrity:'sha512-'+createHash('sha512').update('qualified bytes').digest('base64')};}
 await writeFile(path.join(template,'locks/manta.json'),JSON.stringify({manta:{compositionSchema:2},lockfileVersion:3,packages:{'':{workspaces:['apps/backend','apps/storefront']},'apps/storefront':{name:'starter-manta'},'apps/backend':{dependencies},...entries}}));
 await writeFile(path.join(archives,`mantajs-core-${versions.core}.tgz`),'rebuilt bytes, same version');
 const result=cli(cwd,['shop','--database','local','--composition','core','--packages-dir',archives,'--template-dir',template,'--yes'],env);
 assert.notEqual(result.status,0);assert.match(result.stderr,/@mantajs\/core.*integrity/);assert.equal(existsSync(env.TRACE),false,'No prerequisite process or DB command should run');assert.equal(existsSync(path.join(cwd,'shop')),false);
});

for(const composition of ['core',undefined]) test(`scaffolding preserves native Medusa security and exact script approvals for ${composition}`,async()=>{
 const {cwd,template}=await fixture();
 const shipped=JSON.parse(await readFile(new URL('../application/package.json',import.meta.url)));
 assert.equal(shipped.packageManager,'npm@11.21.3');
 assert.deepEqual(shipped.overrides,{
  '@medusajs/cloud':{dompurify:'3.5.0'},
  '@rushstack/node-core-library':{ajv:'8.20.0',semver:'7.8.6'},
  'glob@14.0.2':'14.0.6',
  '@mapbox/node-pre-gyp@2.0.3':{tar:'8.1.12'},
 });
 assert.deepEqual(shipped.allowScripts,{
  '@swc/core@1.16.30':true,
  'msgpackr-extract@3.0.7':true,
  'protobufjs@7.6.6':true,
  '@medusajs/telemetry@2.25.2':true,
 });
 const source=JSON.parse(await readFile(path.join(template,'package.json')));
 await writeFile(path.join(template,'package.json'),JSON.stringify({...source,overrides:shipped.overrides,packageManager:shipped.packageManager,allowScripts:shipped.allowScripts}));
 const result=cli(cwd,['shop',...(composition?['--composition',composition]:[]),'--no-storefront','--template-dir',template,'--no-install','--yes']);
 assert.equal(result.status,0,result.stderr);
 const generated=JSON.parse(await readFile(path.join(cwd,'shop/package.json')));
 assert.deepEqual(generated.allowScripts,shipped.allowScripts);
 assert.deepEqual(generated.overrides,shipped.overrides);
 assert.equal(generated.packageManager,'npm@11.21.3');
 assert.deepEqual(generated.workspaces,['apps/backend']);
});

async function bundledArchives(cwd,template) {
 const vendor=path.join(cwd,'.creator/vendor');await mkdir(vendor,{recursive:true});
 for(const [name,version]of Object.entries(versions))await writeFile(path.join(vendor,`mantajs-${name}-${version}.tgz`),'fixture');
 await mkdir(path.join(template,'vendor'),{recursive:true});await writeFile(path.join(template,'vendor/preview.tgz'),'unused preview');
 await mkdir(path.join(template,'apps/backend/vendor/medusa-cloud-types'),{recursive:true});await writeFile(path.join(template,'apps/backend/vendor/medusa-cloud-types/index.d.ts'),'export {};');
}
test('bundled preview archives never opt the default registry project into file dependencies',async()=>{
 const {cwd,template}=await fixture();await bundledArchives(cwd,template);const env=await processes(cwd);
 const result=cli(cwd,['shop','--template-dir',template,'--no-install','--yes'],env);
 assert.equal(result.status,0,result.stderr);
 const deps=JSON.parse(await readFile(path.join(cwd,'shop/apps/backend/package.json'))).dependencies;
 for(const [name,version]of Object.entries(selectedVersions({composition:'sales-desk-approvals'})))assert.equal(deps[`@mantajs/${name}`],version);
 assert.equal(existsSync(path.join(cwd,'shop/vendor')),false);
 assert.equal(existsSync(path.join(cwd,'shop/apps/backend/vendor/medusa-cloud-types/index.d.ts')),true);
 assert.equal(existsSync(env.TRACE),false,'no-install must not invoke npm or Docker');
 const dry=cli(cwd,['planned','--dry-run','--yes'],env);assert.equal(dry.status,0,dry.stderr);
 assert.equal(existsSync(path.join(cwd,'planned')),false);assert.equal(existsSync(env.TRACE),false);
});
test('bundled archives do not bypass registry availability failure before project or database writes',async()=>{
 const {cwd,template}=await fixture();await bundledArchives(cwd,template);const env=await processes(cwd,`view @mantajs/core@${versions.core} version`);
 const result=cli(cwd,['shop','--template-dir',template,'--yes'],env);
 assert.notEqual(result.status,0);assert.equal(existsSync(path.join(cwd,'shop')),false);
 const calls=(await readFile(env.TRACE,'utf8')).trim().split('\n').map(JSON.parse);
 assert.deepEqual(calls.map(x=>[x.command,x.args]),[['npm',['--version']],['npm',['view',`@mantajs/core@${versions.core}`,'version']]]);
});

test('connect-docs help is available without generation or client installation',()=>{
 const help=spawnSync(process.execPath,[bin,'connect-docs','--help'],{encoding:'utf8'});
 assert.equal(help.status,0,help.stderr);assert.match(help.stdout,/Manta \+ Medusa/);
});

for(const starter of ['manta','forge'])for(const storefront of [true,false]){
 test(`registry ${starter} storefront=${storefront} preserves the exact qualified graph and SHA-512`,async()=>{
  const {cwd,template}=await fixture(),env=await processes(cwd);
  const filename=path.join(template,'locks',starter+'-sales-desk-approvals'+(storefront?'':'-backend')+'.json');
  const before=await readFile(filename,'utf8'),expected=JSON.parse(before);
  const result=cli(cwd,['shop','--starter',starter,...(storefront?[]:['--no-storefront']),'--template-dir',template,'--no-install','--yes'],env);
  assert.equal(result.status,0,result.stderr);
  assert.match(result.stdout,/Install: npm ci/);
  assert.equal(existsSync(env.TRACE),false);
  assert.equal(await readFile(filename,'utf8'),before);
  const lock=JSON.parse(await readFile(path.join(cwd,'shop/package-lock.json')));
  expected.name=expected.packages[''].name='shop';
  for(const [name,version] of Object.entries(selectedVersions({composition:'sales-desk-approvals'}))){
   const pkg='@mantajs/'+name;
   expected.packages['apps/backend'].dependencies[pkg]=version;
   expected.packages['node_modules/'+pkg].resolved=`https://registry.npmjs.org/${pkg}/-/${name}-${version}.tgz`;
  }
  assert.deepEqual(lock,expected);
  const committed=spawnSync('git',['show','HEAD:package-lock.json'],{cwd:path.join(cwd,'shop'),encoding:'utf8'});
  assert.equal(committed.status,0,committed.stderr);
  assert.equal(committed.stdout,await readFile(path.join(cwd,'shop/package-lock.json'),'utf8'));
  if(!storefront) {
   const ci=spawnSync('npm',['ci','--offline','--dry-run','--ignore-scripts','--no-audit','--no-fund'],{
    cwd:path.join(cwd,'shop'),encoding:'utf8',timeout:15000,env:{...process.env,npm_config_cache:path.join(cwd,'cache')}
   });
   assert.equal(ci.status,0,ci.stderr);
  }
  assert.equal(existsSync(path.join(cwd,'shop/vendor')),false);
 });
}
for(const [kind,mutate] of [
 ['missing lock',async ({file})=>{await rm(file);}],
 ['missing bundled archive',async ({cwd})=>rm(path.join(cwd,'.creator/vendor',`mantajs-dashboard-${versions.dashboard}.tgz`))],
 ['wrong storefront lock',async ({lock})=>{lock.packages['apps/storefront'].name='starter-forge';}],
 ['rebuilt vendor',async ({cwd})=>writeFile(path.join(cwd,'.creator/vendor',`mantajs-core-${versions.core}.tgz`),'rebuilt')],
 ['missing integrity',async ({entry})=>{delete entry.integrity;}],
 ['extra integrity',async ({entry})=>{entry.integrity+=' '+entry.integrity;}],
 ['wrong location',async ({entry})=>{entry.resolved='file:vendor/other.tgz';}],
 ['wrong version',async ({entry})=>{entry.version='0.0.0';}],
 ['unexpected local archive',async ({lock})=>{lock.packages['node_modules/other']={resolved:'file:vendor/other.tgz'};}],
 ['unexpected duplicate',async ({lock,entry})=>{lock.packages['apps/backend/node_modules/@mantajs/core']=entry;}],
]){
 test(`registry refuses ${kind} before npm, Git or DB creation`,async()=>{
  const {cwd,template}=await fixture(),env=await failingGitAfterDatabase(cwd);
  const file=path.join(template,'locks/manta-sales-desk-approvals.json'),lock=JSON.parse(await readFile(file));
  await mutate({cwd,file,lock,entry:lock.packages['node_modules/@mantajs/core']});
  if(existsSync(file))await writeFile(file,JSON.stringify(lock));
  const result=cli(cwd,['shop','--template-dir',template,'--database','local','--yes'],env);
  assert.notEqual(result.status,0);
  assert.match(result.stderr,/lock|archive|integrity/i);
  assert.equal(existsSync(env.TRACE),false);
  assert.equal(existsSync(path.join(cwd,'shop')),false);
 });
}
test('a failed npm ci never retries with npm install',async()=>{
 const {cwd,template}=await fixture(),env=await processes(cwd,'ci --no-audit --no-fund');
 const result=cli(cwd,['shop','--template-dir',template,'--skip-db','--yes'],env);
 assert.notEqual(result.status,0);
 const commands=(await readFile(env.TRACE,'utf8')).trim().split('\n').map(JSON.parse);
 assert.deepEqual(commands.filter(x=>['ci','install'].includes(x.args[0])).map(x=>x.args[0]),['ci']);
});
test('generated lock is committed even if the user ignores package-lock.json globally',async()=>{
 const {cwd,template}=await fixture(),ignore=path.join(cwd,'global-ignore');
 await writeFile(ignore,'package-lock.json\n');
 const result=cli(cwd,['shop','--template-dir',template,'--no-install','--yes'],{
  GIT_CONFIG_COUNT:'1',GIT_CONFIG_KEY_0:'core.excludesFile',GIT_CONFIG_VALUE_0:ignore
 });
 assert.equal(result.status,0,result.stderr);
 const file=spawnSync('git',['show','HEAD:package-lock.json'],{cwd:path.join(cwd,'shop'),encoding:'utf8'});
 assert.equal(file.status,0,file.stderr);
 assert.equal(file.stdout,await readFile(path.join(cwd,'shop/package-lock.json'),'utf8'));
});

test('Sales Proposal in unattended setup is opt-in and generates matching workspace, storefront and backend-only configurations', async t => {
  for(const starter of ['manta','forge'])for(const storefront of [true,false]){
    const {cwd, template}=await fixture();
    t.after(()=>rm(cwd,{recursive:true,force:true}));
    const args=['shop','--composition','sales-proposals','--starter',starter,'--mode','mixed','--template-dir',template,'--no-install','--yes',...(storefront?[]:['--no-storefront'])];
    const missing=cli(cwd,[...args]);
    assert.notEqual(missing.status,0);
    assert.match(missing.stderr,/Missing qualified starter lock/);
    await installationFixture(template,path.join(cwd,'.creator/vendor'),'sales-desk');
    const result=cli(cwd,args);
    assert.equal(result.status,0,result.stderr);
    const read=file=>readFile(path.join(cwd,'shop',file),'utf8');
    assert.match(result.stdout,/Sales Proposal/);
    assert.equal(JSON.parse(await read('manta.project.json')).composition,'sales-desk');
    const dependencies=JSON.parse(await read('apps/backend/package.json')).dependencies;
    assert.deepEqual(dependencies,{'@mantajs/core':versions.core,'@mantajs/dashboard':versions.dashboard,'@mantajs/sales-proposals':versions.core});
    const config=await read('apps/backend/medusa-config.ts');
    assert.match(config,/@mantajs\/core[\s\S]*@mantajs\/sales-proposals/);
    assert.doesNotMatch(config,/@mantajs\/(quotation|company-credit|bank-transfer|documents)/);
    if(storefront)assert.match(await read('apps/storefront/next.config.ts'),/"plugins":\s*\[\s*"sales-proposals"\s*\]/);
    else assert.equal(existsSync(path.join(cwd,'shop/apps/storefront')),false);
  }
});

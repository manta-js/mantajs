import {createHash} from 'node:crypto';
import {test} from 'node:test';
import {versions,selectedVersions} from '../src/project.mjs';
import assert from 'node:assert/strict';
import {cp,mkdtemp,mkdir,writeFile,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
const source=new URL('../',import.meta.url).pathname;
test('assembles backend source and pinned independent storefront; rejects mismatch, runtime and tampering',async()=>{
 const root=await mkdtemp(path.join(tmpdir(),'manta-bundle-'));
 try {
  const frontend=path.join(root,'storefront'),repository=path.join(root,'monorepo'),cli=path.join(repository,'packages/creator'),application=path.join(cli,'application');
  const git=(cwd,args)=>{const r=spawnSync('git',['-C',cwd,...args],{encoding:'utf8'});assert.equal(r.status,0,r.stderr);return r.stdout.trim();};
  const commit=cwd=>{git(cwd,['add','.']);git(cwd,['-c','user.name=Local Test','-c','user.email=test@example.test','commit','-qm','fixture']);return git(cwd,['rev-parse','HEAD']);};
  await mkdir(frontend);await mkdir(cli,{recursive:true});
  for(const name of ['src','scripts','package.json'])await cp(path.join(source,name),path.join(cli,name),{recursive:true});
  await mkdir(path.join(application,'apps/backend'),{recursive:true});
  await writeFile(path.join(application,'package.json'),'{}');await writeFile(path.join(application,'apps/backend/package.json'),'{}');
  await writeFile(path.join(application,'manta.project.json'),'{"composition":"all"}');
  await cp(path.join(source,'application/apps/backend/medusa-config.ts'),path.join(application,'apps/backend/medusa-config.ts'));
  await mkdir(path.join(application,'locks'));
  await writeFile(path.join(application,'locks/manta-all.json'),'{}');
  await mkdir(path.join(application,'apps/backend/src/lib'),{recursive:true});
  await writeFile(path.join(application,'apps/backend/src/lib/bank-transfer-access.ts'),'obsolete');
  await writeFile(path.join(application,'apps/backend/src/lib/demo-documents.ts'),'obsolete');
  await writeFile(path.join(application,'.gitignore'),'.env\nnode_modules/\n');
  await writeFile(path.join(frontend,'package.json'),'{}');await writeFile(path.join(frontend,'LICENSE'),'reserved fixture license');
  await writeFile(path.join(frontend,'.gitignore'),'node_modules/\n');
  await mkdir(path.join(frontend,'.harness'));
  await writeFile(path.join(frontend,'.harness/quality-policy.json'),'{}');
  await writeFile(path.join(frontend,'.quality-policy.json'),'{}');
  await writeFile(path.join(frontend,'README.md'),'Standalone notes: optional commerce extensions');
  git(frontend,['init','-q']);const revision=commit(frontend);
  await writeFile(path.join(cli,'storefront-source.json'),JSON.stringify({repository:'https://example.test/storefront.git',commit:revision}));
  git(repository,['init','-q']);commit(cli);
  const run=(file,args=[])=>spawnSync(process.execPath,[path.join(cli,'scripts',file),...args],{encoding:'utf8'});
  assert.notEqual(run('verify-bundle.mjs').status,0,'source checkout is not silently packable');
  const bundled=run('bundle-starter.mjs',[frontend]);assert.equal(bundled.status,0,bundled.stderr);
  assert.equal(run('verify-bundle.mjs').status,0);
  const provenance=JSON.parse(await readFile(path.join(cli,'starter-source.json'),'utf8'));
  assert.equal(provenance.storefront.commit,revision);assert.equal(provenance.storefront.repository,'https://example.test/storefront.git');
  assert.equal(await readFile(path.join(cli,'templates/application/apps/storefront/LICENSE'),'utf8'),'reserved fixture license');
  const expected={'@mantajs/core':versions.core,'@mantajs/dashboard':versions.dashboard};
  assert.deepEqual(JSON.parse(await readFile(path.join(cli,'templates/application/apps/backend/package.json'))).dependencies,expected);
  assert.equal(JSON.parse(await readFile(path.join(cli,'templates/application/manta.project.json'))).composition,'core');
  assert.doesNotMatch(Object.keys(provenance.files).join(' '),/bank-transfer|demo-documents|manta-all/);
  assert.doesNotMatch(await readFile(path.join(cli,'templates/application/apps/backend/medusa-config.ts'),'utf8'),/@mantajs\/(?!core|dashboard)/);
  // Check real Git identity/content, not a literal expected commit string.
  assert.equal(provenance.storefront.snapshotTree,git(frontend,['rev-parse',revision+'^{tree}']));
  for(const file of git(frontend,['ls-tree','-r','--name-only',revision]).split('\n')) {
    if(file.startsWith('.harness/')||file==='.quality-policy.json'||file==='README.md')continue;
    const sourcePath='apps/storefront/'+file;
    const bundledPath=provenance.transforms.find(item=>item.source===sourcePath)?.bundled??sourcePath;
    const expected=spawnSync('git',['-C',frontend,'show',revision+':'+file]);
    assert.equal(expected.status,0);
    assert.deepEqual(await readFile(path.join(cli,'templates/application',bundledPath)),expected.stdout,file);
  }
  // Forge exports the same canonical backend with a separate source reference.
  await writeFile(path.join(cli,'storefront-forge-source.json'),JSON.stringify({repository:'https://example.test/forge.git',commit:revision}));commit(cli);
  const forge=run('bundle-starter.mjs',[frontend,'-','forge']);assert.equal(forge.status,0,forge.stderr);
  assert.equal(run('verify-bundle.mjs',['forge']).status,0);
  const forgeSource=JSON.parse(await readFile(path.join(cli,'starter-forge-source.json'),'utf8'));assert.equal(forgeSource.storefront.repository,'https://example.test/forge.git');
  assert.deepEqual(JSON.parse(await readFile(path.join(cli,'templates/application-forge/apps/backend/package.json'))).dependencies,expected);
  for(const name of ['application','application-forge']){
   const dir=path.join(cli,'templates',name,'apps/storefront');
   for(const rel of ['.harness/quality-policy.json','.quality-policy.json'])await assert.rejects(readFile(path.join(dir,rel)),{code:'ENOENT'});
   assert.equal(await readFile(path.join(dir,'README.md'),'utf8'),await readFile(path.join(cli,'scripts/storefront-readme.md'),'utf8'));
  }
  const archives=path.join(root,'archives');await mkdir(archives);
  for(const [name,version]of Object.entries(versions))await writeFile(path.join(archives,`mantajs-${name}-${version}.tgz`),'fixture');
  const locks=['manta','manta-backend','forge','forge-backend'];
  const writeLock=(name,body='fixture')=>{
    const packages={'apps/storefront':{},'apps/backend':{dependencies:{}}};
    const composition=name.includes('sales-desk')?'sales-desk':'core';
    for(const [id,version] of Object.entries(selectedVersions({composition}))){
      const filename=`mantajs-${id}-${version}.tgz`;
      packages['apps/backend'].dependencies['@mantajs/'+id]='file:../../vendor/'+filename;
      packages['node_modules/@mantajs/'+id]={version,resolved:'file:vendor/'+filename,
        integrity:'sha512-'+createHash('sha512').update(body).digest('base64')};
    }
    return writeFile(path.join(application,'locks',name+'.json'),JSON.stringify({manta:{compositionSchema:2},packages}));
  };
  for(const name of locks)await writeLock(name);
  for(const name of locks){
    await rm(path.join(application,'locks',name+'.json'));commit(cli);
    const missing=run('bundle-starter.mjs',[frontend,archives,name.split('-')[0]]);
    assert.notEqual(missing.status,0,'private archives require '+name);
    assert.match(missing.stderr,/missing qualified lock/i);
    await writeLock(name);commit(cli);
  }
  assert.equal(run('bundle-starter.mjs',[frontend,archives]).status,0);
  const shared=run('bundle-starter.mjs',[frontend,'-','forge']);assert.equal(shared.status,0,shared.stderr);
  assert.equal(run('verify-bundle.mjs').status,0);assert.equal(run('verify-bundle.mjs',['forge']).status,0);
  const sharedSource=JSON.parse(await readFile(path.join(cli,'starter-forge-source.json'),'utf8'));assert.equal(Object.keys(sharedSource.files).filter(file=>file.startsWith('../vendor/')).length,Object.keys(selectedVersions()).length);
  await writeFile(path.join(cli,'templates/application/extra.mjs'),'console.log(1)');
  assert.notEqual(run('verify-bundle.mjs').status,0,'unrecorded file refused');await rm(path.join(cli,'templates/application/extra.mjs'));
  await writeFile(path.join(cli,'templates/application/package.json'),'{"changed":true}');
  assert.notEqual(run('verify-bundle.mjs').status,0,'changed content refused');
  await writeFile(path.join(frontend,'dirty.txt'),'not committed');
  assert.notEqual(run('bundle-starter.mjs',[frontend]).status,0,'dirty storefront refused');
  await rm(path.join(frontend,'dirty.txt'));
  await mkdir(path.join(frontend,'node_modules'));await writeFile(path.join(frontend,'node_modules/ignored'),'runtime');
  const ignored=run('bundle-starter.mjs',[frontend]);assert.equal(ignored.status,0,ignored.stderr);
  assert.equal(run('verify-bundle.mjs').status,0,'only tracked storefront files are exported');
  await writeFile(path.join(frontend,'new.txt'),'revision changed');commit(frontend);
  assert.notEqual(run('bundle-starter.mjs',[frontend]).status,0,'unpinned storefront revision refused');
  git(frontend,['checkout','--detach',revision]);
  await writeFile(path.join(application,'dirty.txt'),'uncommitted backend');
  assert.notEqual(run('bundle-starter.mjs',[frontend]).status,0,'dirty backend refused');await rm(path.join(application,'dirty.txt'));
  await writeFile(path.join(archives,`mantajs-sales-proposals-${versions.core}.tgz`),'fixture');
  for(const name of ['manta','forge']){
    await writeLock(name+'-sales-desk');
    await writeLock(name+'-sales-desk-backend');
  }
  commit(cli);
  for(const name of ['manta','forge']){
    const desk=run('bundle-starter.mjs',[frontend,archives,name,'sales-desk']);
    assert.equal(desk.status,0,desk.stderr);
    const verified=run('verify-bundle.mjs',[name]);
    assert.equal(verified.status,0,verified.stderr);
  }
  await writeLock('manta-sales-desk','different build');commit(cli);
  const stale=run('bundle-starter.mjs',[frontend,archives,'manta','sales-desk']);
  assert.equal(stale.status,0,stale.stderr);
  assert.match(run('verify-bundle.mjs').stderr,/Bundled archive differs/);
  await mkdir(path.join(application,'apps/storefront'));await writeFile(path.join(application,'apps/storefront/package.json'),'{}');commit(cli);
  assert.notEqual(run('bundle-starter.mjs',[frontend]).status,0,'maintained frontend mirror refused');
 } finally {await rm(root,{recursive:true,force:true});}
});

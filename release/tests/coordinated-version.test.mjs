import test from 'node:test';
import assert from 'node:assert/strict';
import {coordinatedVersion,versionReferences,versionLock,qualifiedArchives,prepareVersion} from '../set-suite-version.mjs';

test('coordinated preparation accepts canonical stable/prerelease versions and refuses ambiguous identities',()=>{
 assert.equal(coordinatedVersion('2.0.0'),'2.0.0');
 assert.equal(coordinatedVersion('1.1.0-alpha.1'),'1.1.0-alpha.1');
 assert.equal(coordinatedVersion('1.1.0-beta.1'),'1.1.0-beta.1');
 for(const value of ['1.1.0-alpha.01','02.0.0','2.0','v2.0.0','2.0.0+build'])assert.throws(()=>coordinatedVersion(value));
});

test('all internal dependency kinds align while Medusa and private application version remain unchanged',()=>{
 const input={version:'0.1.0',dependencies:{'@mantajs/core':'^1.2.0','@medusajs/framework':'2.25.1'},peerDependencies:{'@mantajs/core':'^1.2.0'},devDependencies:{'@mantajs/dashboard':'1.0.6'},optionalDependencies:{'@mantajs/bank-transfer':'1.0.2','@mantajs/documents':'0.6.2'}};
 const output=versionReferences(input,'2.0.0');
 assert.equal(output.version,'0.1.0');assert.equal(output.dependencies['@medusajs/framework'],'2.25.1');
 for(const kind of ['dependencies','peerDependencies','devDependencies','optionalDependencies'])for(const [name,value]of Object.entries(output[kind]))if(name.startsWith('@mantajs/'))assert.equal(value,'2.0.0');
 assert.equal(input.dependencies['@mantajs/core'],'^1.2.0');
});

test('pre-archive locks remove stale integrity and final binding requires exact new archive record',()=>{
 const lock={packages:{'apps/backend':{dependencies:{'@mantajs/core':'file:../../vendor/mantajs-core-1.2.0.tgz'}},'node_modules/@mantajs/core':{version:'1.2.0',resolved:'file:vendor/mantajs-core-1.2.0.tgz',integrity:'old'},'node_modules/pg':{version:'8.16.3',integrity:'pg'}}};
 assert.throws(()=>versionLock(lock,'2.0.0'),/Exact new archive/);
 const pending=versionLock(lock,'2.0.0',null,{pendingArchives:true});
 assert.equal(pending.packages['node_modules/@mantajs/core'].version,'2.0.0');
 assert.equal(pending.packages['node_modules/@mantajs/core'].resolved,'file:vendor/mantajs-core-2.0.0.tgz');
 assert.equal(pending.packages['node_modules/@mantajs/core'].integrity,undefined);
 assert.equal(pending.packages['apps/backend'].dependencies['@mantajs/core'],'file:../../vendor/mantajs-core-2.0.0.tgz');
 const exact=versionLock(pending,'2.0.0',new Map([['@mantajs/core',{integrity:'new-exact'}]]));
 assert.equal(exact.packages['node_modules/@mantajs/core'].integrity,'new-exact');
 assert.deepEqual(exact.packages['node_modules/pg'],lock.packages['node_modules/pg']);
 assert.equal(lock.packages['node_modules/@mantajs/core'].integrity,'old');
});

 test('coordinated archive binding requires all eleven plugins including independent Documents',async()=>{
 const {mkdtemp,writeFile,rm}=await import('node:fs/promises');const {tmpdir}=await import('node:os');const {join}=await import('node:path');const {createHash}=await import('node:crypto');const {VENDOR_NAMES}=await import('../prepare-suite.mjs');const d=await mkdtemp(join(tmpdir(),'coordinated-eleven-'));try{const records=[];for(const name of VENDOR_NAMES){const body=Buffer.from('owned archive identity fixture '+name),path=join(d,name.replace('@','').replace('/','-')+'.tgz');await writeFile(path,body);records.push({name,path,version:'1.1.0-alpha.1',sha256:createHash('sha256').update(body).digest('hex'),integrity:'sha512-'+createHash('sha512').update(body).digest('base64')});}assert.equal(qualifiedArchives({packages:records},'1.1.0-alpha.1').size,11);assert.throws(()=>qualifiedArchives({packages:records.filter(row=>row.name!=='@mantajs/documents')},'1.1.0-alpha.1'));}finally{await rm(d,{recursive:true,force:true});}
 });


test('version setter stages CLI Beta default tag consistently without moving any Alpha tag',async()=>{
 const {mkdtemp,mkdir,writeFile,readFile,rm}=await import('node:fs/promises');
 const {tmpdir}=await import('node:os');const {join,dirname}=await import('node:path');
 const {WORKSPACES,releaseTag}=await import('../prepare-suite.mjs');
 for(const version of ['1.1.0-beta.1','1.1.0-beta.2','1.1.0-alpha.2','1.1.0-beta.0','2.0.0-beta.1']){
  const root=await mkdtemp(join(tmpdir(),'owned-coordinated-version-'));
  const put=async(file,value)=>{await mkdir(dirname(join(root,file)),{recursive:true});await writeFile(join(root,file),typeof value==='string'?value:JSON.stringify(value)+'\n');};
  try{
   await put('package.json',{name:'owned-fixture',private:true,version:'1.1.0-alpha.1',workspaces:Object.values(WORKSPACES)});
   for(const [name,path]of Object.entries(WORKSPACES))await put(path+'/package.json',{name,version:'1.1.0-alpha.1',publishConfig:{access:'public',tag:'alpha'},peerDependencies:{'@medusajs/framework':'2.25.1'}});
   for(const file of ['package-lock.json','packages/create-manta-app/package-lock.json'])await put(file,{lockfileVersion:3,packages:{}});
   const cli='packages/create-manta-app/';
   await put(cli+'src/project.mjs',"export const versions = {};\nexport const options={release:'1.1.0-alpha.1'};\n");
   await put(cli+'src/cli.mjs',"const version='1.1.0-alpha.1';\nconsole.log('Manta Core 1.1.0-alpha.1 / Dashboard 1.1.0-alpha.1');\n");
   for(const file of ['application/package.json','application/apps/backend/package.json'])await put(cli+file,{name:'owned-private-app',private:true,version:'0.1.0',dependencies:{'@mantajs/core':'1.1.0-alpha.1','@medusajs/framework':'2.25.1'}});
   for(const starter of ['manta','forge'])for(const suffix of ['','-backend','-all','-all-backend'])await put(cli+`application/locks/${starter}${suffix}.json`,{lockfileVersion:3,packages:{'node_modules/pg':{version:'8.16.3',integrity:'unchanged-native'}}});
   const prepared=prepareVersion(root,version,{apply:true});assert.equal(prepared.applied,true);assert.equal(prepared.nativeCompositionQualificationRequired,true);
   for(const [name,path]of Object.entries(WORKSPACES)){
    const manifest=JSON.parse(await readFile(join(root,path,'package.json')));
    assert.equal(manifest.version,version);assert.equal(manifest.peerDependencies['@medusajs/framework'],'2.25.1');
    const expected=name==='create-manta-app'&&['1.1.0-beta.1','1.1.0-beta.2'].includes(version)?'latest':releaseTag(version);assert.equal(manifest.publishConfig.tag,expected);
   }
   assert.equal(JSON.parse(await readFile(join(root,'package.json'))).private,true);
   assert.equal(JSON.parse(await readFile(join(root,cli+'application/package.json'))).version,'0.1.0');
  }finally{await rm(root,{recursive:true,force:true});}
 }
});

test('Core rehearsal changes only the three selected workspaces and four Core locks',async t=>{
 const {mkdtemp,mkdir,writeFile,readFile,copyFile,rm}=await import('node:fs/promises');
 const {tmpdir}=await import('node:os');
 const {join,dirname}=await import('node:path');
 const {WORKSPACES,releaseSelection}=await import('../prepare-suite.mjs');
 const root=await mkdtemp(join(tmpdir(),'core-release-fixture-'));
 t.after(()=>rm(root,{recursive:true,force:true}));
 const source=new URL('../../',import.meta.url);
 const manifest=JSON.parse(await readFile(new URL('package.json',source)));
 manifest.workspaces=releaseSelection('core').packages.map(name=>WORKSPACES[name]);
 await writeFile(join(root,'package.json'),JSON.stringify(manifest));
 const cli='packages/create-manta-app/';
 for(const file of ['package-lock.json',...manifest.workspaces.map(dir=>dir+'/package.json'),
  ...['package-lock.json','src/project.mjs','src/cli.mjs','application/package.json','application/apps/backend/package.json',
   ...['manta','forge','manta-backend','forge-backend'].map(name=>'application/locks/'+name+'.json')].map(path=>cli+path)]){
  await mkdir(dirname(join(root,file)),{recursive:true});
  await copyFile(new URL(file,source),join(root,file));
 }
 const paths=prepareVersion(root,'1.1.0-alpha.99',{composition:'core'}).changes.map(row=>row.file);
 assert.deepEqual(paths.filter(file=>file.includes('/locks/')).sort(),['forge-backend','forge','manta-backend','manta'].map(name=>'packages/create-manta-app/application/locks/'+name+'.json').sort());
 assert(paths.includes('packages/core/package.json'));
 assert(paths.includes('packages/dashboard/package.json'));
 assert(paths.includes('packages/create-manta-app/package.json'));
 assert(paths.every(file=>!file.startsWith('packages/')||/^packages\/(core|dashboard|create-manta-app)\//.test(file)));
 assert.throws(()=>prepareVersion(root,'1.1.0-alpha.99'),/workspace set/);
 assert.throws(()=>qualifiedArchives({packages:[{name:'@mantajs/core'},{name:'@mantajs/dashboard'},{name:'@mantajs/lists'}]},'1.1.0-alpha.4','core'),/Unexpected archives/);
});

test('Approvals rehearsal stages five workspaces and all sixteen starter locks',()=>{
 const root=new URL('../../',import.meta.url).pathname;
 const version='1.1.0-beta.99';
 const files=prepareVersion(root,version,{composition:'sales-desk-approvals'}).changes.map(row=>row.file);
 const expected=['manta','forge'].flatMap(starter=>['','-backend','-sales-desk','-sales-desk-backend','-approvals','-approvals-backend','-sales-desk-approvals','-sales-desk-approvals-backend'].map(suffix=>
  'packages/create-manta-app/application/locks/'+starter+suffix+'.json'));
 assert.deepEqual(files.filter(file=>file.includes('/locks/')).sort(),expected.sort());
 for(const dir of ['core','dashboard','sales-proposals','approvals','create-manta-app'])assert.ok(files.includes('packages/'+dir+'/package.json'));
 assert.throws(()=>prepareVersion(root,version,{composition:'core'}),/workspace set/);
 assert.throws(()=>prepareVersion(root,version),/workspace set/);
 assert.throws(()=>qualifiedArchives({packages:[{name:'@mantajs/core'},{name:'@mantajs/dashboard'},{name:'@mantajs/documents'}]},version,'sales-desk'),/Unexpected archives/);
});

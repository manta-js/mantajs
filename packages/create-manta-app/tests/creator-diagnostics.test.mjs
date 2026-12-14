import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdir,mkdtemp,readFile,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {MantaProjectCreator} from '../src/manta-project-creator.mjs';
test('project installation routes real child diagnostics to ignored private project storage',async t=>{
 const cwd=await mkdtemp(path.join(tmpdir(),'manta-creator-diagnostics-'));t.after(()=>rm(cwd,{recursive:true,force:true}));
 const dest=path.join(cwd,'shop'),bin=path.join(cwd,'bin');await mkdir(dest);await mkdir(bin);
 await writeFile(path.join(bin,'npm'),`#!${process.execPath}\nprocess.stderr.write('installer-private-fixture');process.exitCode=17;`,{mode:0o755});
 const creator=new MantaProjectCreator({cwd,name:'shop',install:true,skipDb:true,storefront:false});
 creator.environment.PATH=bin+path.delimiter+(process.env.PATH??'');
 let failure;try{await creator.setupProject();}catch(error){failure=error;}
 assert.ok(failure,'installer must reject');
 const error=failure;
 assert.equal(error.exitCode,17);assert.equal(error.stage,'Dependency installation');
 assert.equal(path.dirname(error.logPath),path.join(dest,'.starter','cli-logs'));
 assert.ok((await readFile(error.logPath,'utf8')).includes('installer-private-fixture'));
});
for(const kind of ['login','invite'])test(`merchant onboarding opens the validated ${kind} access produced by setup`,async t=>{
 const cwd=await mkdtemp(path.join(tmpdir(),'manta-merchant-access-'));t.after(()=>rm(cwd,{recursive:true,force:true}));
 const creator=new MantaProjectCreator({cwd,name:'shop'}),starter=path.join(creator.dest,'apps/backend/.starter');await mkdir(starter,{recursive:true});
 const url=`http://localhost:9000/app/${kind}${kind==='invite'?'?token=private-invitation':''}`;
 await writeFile(path.join(starter,'admin-access.json'),JSON.stringify({version:1,kind,email:'merchant@example.test',url}));
 assert.equal((await creator.getMerchantAccessUrl()).href,url);
});
test('legacy invitation is used only when the new access artifact is absent',async t=>{
 const cwd=await mkdtemp(path.join(tmpdir(),'manta-merchant-legacy-'));t.after(()=>rm(cwd,{recursive:true,force:true}));
 const creator=new MantaProjectCreator({cwd,name:'shop'}),starter=path.join(creator.dest,'apps/backend/.starter');await mkdir(starter,{recursive:true});
 await writeFile(path.join(starter,'admin-invitation.txt'),'http://localhost:9000/app/invite?token=legacy-private\n');
 assert.equal((await creator.getMerchantAccessUrl()).pathname,'/app/invite');
 await writeFile(path.join(starter,'admin-access.json'),'{}');
 await assert.rejects(creator.getMerchantAccessUrl(),/Unexpected merchant access/);
});
test('merchant access refuses an external origin, mismatched kind and embedded credentials',async t=>{
 const cwd=await mkdtemp(path.join(tmpdir(),'manta-merchant-invalid-'));t.after(()=>rm(cwd,{recursive:true,force:true}));
 const creator=new MantaProjectCreator({cwd,name:'shop'}),starter=path.join(creator.dest,'apps/backend/.starter');await mkdir(starter,{recursive:true});
 for(const access of [{version:1,kind:'invite',url:'https://example.test/app/invite'},{version:1,kind:'login',url:'http://localhost:9000/app/invite'},{version:1,kind:'login',url:'http://user:password@localhost:9000/app/login'}]){
  await writeFile(path.join(starter,'admin-access.json'),JSON.stringify(access));
  await assert.rejects(creator.getMerchantAccessUrl(),/Unexpected merchant access/);
 }
});

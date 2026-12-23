import {renderBackendConfig} from '../src/static-configuration.mjs';
import { cp, lstat, mkdir, readFile, readdir, rename, rm, writeFile, mkdtemp } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkTemplate,bundleLocks,selectedVersions,validateCompositionLock,coreBackendManifest,pruneApplicationIntegrations } from '../src/project.mjs';
const storefront=process.argv[2];
const starter=process.argv[4]||'manta';
if(!['manta','forge'].includes(starter))throw new Error('Starter must be manta or forge');
const bundleComposition=process.argv[5]??'core';
const variants=bundleLocks(starter,bundleComposition);
const templateName=starter==='forge'?'application-forge':'application';
const provenanceFile=starter==='forge'?'starter-forge-source.json':'starter-source.json';
const pinFile=starter==='forge'?'storefront-forge-source.json':'storefront-source.json';
if(!storefront)throw new Error('Usage: node scripts/bundle-starter.mjs /path/to/starter-manta [/path/to/qualified-package-archives] [manta|forge] [core|sales-desk|sales-desk-approvals]');
const root=fileURLToPath(new URL('../',import.meta.url));
const absolute=path.resolve(storefront);
const git=(cwd,args,encoding='utf8')=>execFileSync('git',['-C',cwd,...args],{encoding,maxBuffer:64*1024*1024});
const value=(cwd,args)=>git(cwd,args).trim();
const pin=JSON.parse(await readFile(path.join(root,pinFile),'utf8'));
if(process.env.MANTA_BUNDLE_COMMIT){if(!/^[a-f0-9]{40}$/.test(process.env.MANTA_BUNDLE_COMMIT))throw new Error('MANTA_BUNDLE_COMMIT must be an exact SHA');pin.commit=process.env.MANTA_BUNDLE_COMMIT;pin.tree=value(absolute,['rev-parse','HEAD^{tree}']);pin.distribution='Explicit local qualification override; not a publication receipt';}
if(!/^[a-f0-9]{40}$/.test(pin.commit)||!pin.repository)throw new Error('Missing pinned storefront provenance.');
if(value(absolute,['rev-parse','HEAD'])!==pin.commit)throw new Error('Storefront HEAD differs from storefront-source.json. Check out the pinned commit.');
if(pin.tree&&value(absolute,['rev-parse','HEAD^{tree}'])!==pin.tree)throw new Error('Storefront tree differs from the selected pin.');
if(value(absolute,['status','--porcelain','--untracked-files=all']))throw new Error('Commit or remove storefront changes before bundling.');
const prefix=value(root,['rev-parse','--show-prefix']);
const sourceCommit=value(root,['rev-parse','HEAD']);
if(value(root,['status','--porcelain','--untracked-files=all','--','application',pinFile]))throw new Error('Commit the backend sources and storefront pin before bundling.');
const sourceTree=value(root,['rev-parse',`HEAD:${prefix}application`]);
// Export tracked content only: ignored local dependencies and configuration can
// never enter an archive. Each source repository remains independent.
async function exportTree(cwd,revision,dest,subdirectory='') {
 await mkdir(dest,{recursive:true});
 const repository=value(cwd,['rev-parse','--show-toplevel']);
 const archive=git(repository,['archive','--format=tar',subdirectory?`${revision}:${subdirectory}`:revision,
  '--','.',':(exclude,glob)**/.harness/**',':(exclude,glob)**/.quality-policy.json'],null);
 execFileSync('tar',['-xf','-','-C',dest],{input:archive});
}
const work=await mkdtemp(path.join(root,'.bundle-'));
try {
 const dest=path.join(work,'application');
 await exportTree(root,sourceCommit,dest,`${prefix}application`);
 try {await lstat(path.join(dest,'apps/storefront'));throw new Error('Backend source must not maintain a storefront mirror.');}catch(e){if(e.code!=='ENOENT')throw e;}
 await exportTree(absolute,pin.commit,path.join(dest,'apps/storefront'));
 // A generated workspace has different setup instructions from a standalone clone.
 await cp(path.join(root,'scripts/storefront-readme.md'),path.join(dest,'apps/storefront/README.md'));
 await checkTemplate(dest);
 // Prune the exported copy before hashing. Never mutate the source template.
 await pruneApplicationIntegrations(dest,{composition:'core'});
 const backend=path.join(dest,'apps/backend');
 const manifestPath=path.join(backend,'package.json');
 const manifest=coreBackendManifest(JSON.parse(await readFile(manifestPath,'utf8')));
 await writeFile(manifestPath,JSON.stringify(manifest,null,2)+'\n');
 const config=path.join(backend,'medusa-config.ts');
 await writeFile(config,renderBackendConfig(await readFile(config,'utf8'),{mode:'b2b'}));
 const metadata=path.join(dest,'manta.project.json');
 const project=JSON.parse(await readFile(metadata,'utf8'));
 await writeFile(metadata,JSON.stringify({...project,composition:'core'},null,2)+'\n');
 try {
  const target=path.join(dest,'SOURCE.json');
  const origin=JSON.parse(await readFile(target,'utf8'));
  origin.composition={backend:{repository:'https://github.com/manta-js/mantajs.git',commit:sourceCommit,sourcePath:`${prefix}application`,tree:sourceTree},storefront:{...pin,tree:value(absolute,['rev-parse','HEAD^{tree}'])}};
  await writeFile(target,JSON.stringify(origin,null,2)+'\n');
 }catch(error){if(error.code!=='ENOENT')throw error;}

 // The standalone storefront's package metadata differs from the original
 // workspace extraction. Preserve it and update the composed lock metadata.
 const frontend=JSON.parse(await readFile(path.join(dest,'apps/storefront/package.json'),'utf8'));
 const archives=process.argv[3]==='-'?null:process.argv[3];
 const lockNames=variants.map(row=>row.filename);
 for(const {filename:name,composition} of variants) {
  const target=path.join(dest,'locks',name);
  try {
   const lock=JSON.parse(await readFile(target,'utf8'));
   validateCompositionLock(lock,{composition});
   if(!name.includes('-backend')) {
    const entry=lock.packages?.['apps/storefront'];
    if(!entry)throw new Error('Composition lock is missing the storefront workspace.');
    for(const field of ['dependencies','devDependencies','optionalDependencies','peerDependencies']) {
     if(JSON.stringify(entry[field]||{})!==JSON.stringify(frontend[field]||{}))throw new Error(`Storefront ${field} differs from the qualified lock; refresh and qualify it before bundling.`);
    }
    for(const field of ['name','version','license','engines']) {
     if(frontend[field]===undefined)delete entry[field];else entry[field]=frontend[field];
    }
    // npm identifies workspace links by the standalone package's current name.
    for(const [key,entry] of Object.entries(lock.packages))if(key.startsWith('node_modules/')&&entry.link&&entry.resolved==='apps/storefront')delete lock.packages[key];
    lock.packages[`node_modules/${frontend.name}`]={resolved:'apps/storefront',link:true};
   }
   await writeFile(target,JSON.stringify(lock,null,2)+'\n');
  }catch(error){
   if(error.code!=='ENOENT')throw error;
   if(archives)throw new Error('Missing qualified lock for private archives: '+name);
  }
 }
 // Never carry another starter's qualified lock into this snapshot.
 const lockDirectory=path.join(dest,'locks');
 try{for(const entry of await readdir(lockDirectory))if(entry.endsWith('.json')&&!lockNames.includes(entry))await rm(path.join(lockDirectory,entry));}catch(error){if(error.code!=='ENOENT')throw error;}
 const transforms=[{source:'scripts/storefront-readme.md',bundled:'apps/storefront/README.md'}];
 async function prepareIgnores(dir,prefix=''){
  for(const entry of await readdir(dir,{withFileTypes:true})){
   const relative=path.posix.join(prefix,entry.name),target=path.join(dir,entry.name);
   if(entry.isDirectory())await prepareIgnores(target,relative);
   else if(entry.name==='.gitignore'){
    try {await lstat(path.join(dir,'gitignore'));throw new Error('Starter contains duplicate gitignore files.');}catch(error){if(error.code!=='ENOENT')throw error;}
    await rename(target,path.join(dir,'gitignore'));transforms.push({source:relative,bundled:path.posix.join(prefix,'gitignore')});
   }
  }
 }
 await prepareIgnores(dest);
 const files={};
 async function hash(dir,prefix=''){
  for(const entry of (await readdir(dir,{withFileTypes:true})).sort((a,b)=>a.name.localeCompare(b.name))){
   const relative=path.posix.join(prefix,entry.name),target=path.join(dir,entry.name);
   if(entry.isDirectory())await hash(target,relative);
   else files[relative]=createHash('sha256').update(await readFile(target)).digest('hex');
  }
 }
 await hash(dest);
 const vendor=path.join(work,'vendor');
 if(archives){
  await mkdir(vendor);
  for(const name of Object.entries(selectedVersions({composition:bundleComposition})).map(([name,version])=>`mantajs-${name}-${version}.tgz`)){
   const source=path.join(path.resolve(archives),name);
   if(!(await lstat(source)).isFile())throw new Error('Candidate package must be a regular archive file.');
   await cp(source,path.join(vendor,name));files[`../vendor/${name}`]=createHash('sha256').update(await readFile(path.join(vendor,name))).digest('hex');
  }
 }
 if(!archives){
  const shared=path.join(root,'vendor');
  try{await lstat(shared);for(const [name,version]of Object.entries(selectedVersions({composition:bundleComposition}))){const filename=`mantajs-${name}-${version}.tgz`;files[`../vendor/${filename}`]=createHash('sha256').update(await readFile(path.join(shared,filename))).digest('hex');}}catch(error){if(error.code!=='ENOENT'||error.path!==shared)throw error;}
 }
 // Replace the previous generated snapshot only after validating both sources.
 await rm(path.join(root,'templates',templateName),{recursive:true,force:true});await mkdir(path.join(root,'templates'),{recursive:true});
 await rename(dest,path.join(root,'templates',templateName));
 if(archives){await rm(path.join(root,'vendor'),{recursive:true,force:true});await rename(vendor,path.join(root,'vendor'));}
 await writeFile(path.join(root,provenanceFile),JSON.stringify({repository:'https://github.com/manta-js/mantajs.git',commit:sourceCommit,applicationTemplate:{repository:'https://github.com/manta-js/mantajs.git',commit:sourceCommit,sourcePath:`${prefix}application`,tree:sourceTree},storefront:{...pin,snapshotTree:value(absolute,['rev-parse','HEAD^{tree}']),sourcePath:'.'},template:templateName,starter,bundleComposition,transforms,files},null,2)+'\n');
 console.log(`Bundled backend ${sourceCommit} and storefront ${pin.commit}: ${Object.keys(files).length} files.`);
}finally{await rm(work,{recursive:true,force:true});}

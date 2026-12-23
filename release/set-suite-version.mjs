// Local preparation only: never builds, publishes, uploads, changes a tag or enables a plan.
import assert from 'node:assert/strict';
import {readFileSync, writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {WORKSPACES,EXTERNAL_REPOSITORIES,npmSemver,publicationTag,releaseSelection} from './prepare-suite.mjs';

const internalNames=new Set([...Object.keys(WORKSPACES),...Object.keys(EXTERNAL_REPOSITORIES)]);
const fields=['dependencies','devDependencies','peerDependencies','optionalDependencies'];
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const readJSON=file=>JSON.parse(readFileSync(file,'utf8'));
const json=value=>JSON.stringify(value,null,2)+'\n';

export function coordinatedVersion(value){
 assert.equal(npmSemver().valid(value??''),value,'One exact semantic suite version is required');
 assert(!value.includes('+'),'Build metadata is not a coordinated publication identity');
 return value;
}

// Exact selected versions are deliberate. External Medusa/runtime ranges remain untouched.
export function versionReferences(manifest,version,{archiveDependencies=false}={}){
 const next=structuredClone(manifest);
 for(const field of fields)for(const name of Object.keys(next[field]??{}))if(internalNames.has(name)){
  const previous=next[field][name];
  next[field][name]=archiveDependencies&&previous.startsWith('file:')
   ?previous.replace(/mantajs-([^/]+)-\d+\.\d+\.\d+(?:-[^/]*)?\.tgz$/,`mantajs-$1-${version}.tgz`)
   :version;
 }
 return next;
}

export function versionLock(lock,version,archives,{pendingArchives=false}={}){
 const next=structuredClone(lock);
 if(next.name==='mantajs'||next.name==='create-manta-app')next.version=version;
 for(const [location,entry]of Object.entries(next.packages??{})){
  Object.assign(entry,versionReferences(entry,version,{archiveDependencies:true}));
  const name=Object.entries(WORKSPACES).find(([,workspace])=>location===workspace)?.[0]
   ??[...internalNames].find(name=>location.endsWith('node_modules/'+name))
   ??(location===''&&internalNames.has(lock.name)?lock.name:null);
  if(location===''&&(lock.name==='mantajs'||lock.name==='create-manta-app'))entry.version=version;
  if(name&&!entry.link){
   entry.version=version;
   if(entry.resolved?.startsWith('file:vendor/')){
    assert(archives?.has(name)||pendingArchives,`Exact new archive is required before rebinding ${name}`);
    const row=archives?.get(name);
    entry.resolved=`file:vendor/mantajs-${name.slice('@mantajs/'.length)}-${version}.tgz`;
    // Missing integrity intentionally refuses CLI use until exact new TARs exist.
    if(row)entry.integrity=row.integrity;else delete entry.integrity;
   }
  }
 }
 return next;
}

export function qualifiedArchives(manifest,version,composition){
 const required=composition===undefined?[...internalNames].filter(name=>name!=='create-manta-app'):[...releaseSelection(composition).vendors];
 const rows=manifest.packages;
 assert(Array.isArray(rows));
 assert.deepEqual(rows.map(row=>row.name).sort(),required.sort(),'Unexpected archives for selected distribution');
 const archives=new Map();
 for(const row of rows){
  assert.equal(row.version,version,'All archive versions must equal the coordinated suite version');
  assert.match(row.sha256??'',/^[a-f0-9]{64}$/);
  assert.match(row.integrity??'',/^sha512-[A-Za-z0-9+/]{86}==$/);
  const bytes=readFileSync(row.path);
  assert.equal(sha(bytes),row.sha256,`Changed archive: ${row.name}`);
  assert.equal('sha512-'+createHash('sha512').update(bytes).digest('base64'),row.integrity,`Changed SRI: ${row.name}`);
  archives.set(row.name,row);
 }
 return archives;
}

export function prepareVersion(repository,version,{archivesManifest,composition,apply=false}={}){
 coordinatedVersion(version);
 const root=resolve(repository),read=file=>readFileSync(resolve(root,file),'utf8');
 const rootManifest=JSON.parse(read('package.json'));
 assert.equal(rootManifest.private,true,'The npm root must remain private');
 const scope=releaseSelection(composition);
 const workspaces=scope.packages.map(name=>WORKSPACES[name]);
 const names=[...scope.packages,...scope.external];
 assert.deepEqual([...rootManifest.workspaces].sort(),workspaces.sort(),'Unexpected workspace set');
 const archives=archivesManifest?qualifiedArchives(readJSON(archivesManifest),version,composition):null;
 const changes=[];
 function stage(file,bytes){const before=read(file);if(before!==bytes)changes.push({file,before,after:bytes,beforeSha256:sha(before),afterSha256:sha(bytes)});}
 const packageFiles=['package.json',...workspaces.map(path=>path+'/package.json')];
 for(const file of packageFiles){
  const manifest=versionReferences(JSON.parse(read(file)),version);
  manifest.version=version;
  if(file!=='package.json'){
   assert.equal(WORKSPACES[manifest.name]+'/package.json',file,'Unexpected package identity');
   manifest.publishConfig={...manifest.publishConfig,access:'public',tag:publicationTag(manifest.name,version)};
  }
  stage(file,json(manifest));
 }
 for(const file of ['package-lock.json','packages/create-manta-app/package-lock.json'])stage(file,json(versionLock(JSON.parse(read(file)),version,archives)));
 const cli='packages/create-manta-app/';
 let project=read(cli+'src/project.mjs');
 const versionExport=/export const versions = \{[^;]*\};/;
 assert(versionExport.test(project),'CLI version map changed shape; review concurrent changes');
 // Sales Desk is an explicit CLI option pinned to the Core version.
 const cliDefaults=['sales-desk','sales-desk-approvals'].includes(composition)?releaseSelection('core').vendors:names;
 const pluginMap=Object.fromEntries(cliDefaults.filter(name=>name!=='create-manta-app').map(name=>[name.slice('@mantajs/'.length),version]));
 project=project.replace(versionExport,`export const versions = ${JSON.stringify(pluginMap)};`);
 assert(/release:'[^']+'/.test(project),'CLI project release changed shape; review concurrent changes');
 project=project.replace(/release:'[^']+'/,`release:'${version}'`);
 stage(cli+'src/project.mjs',project);
 let command=read(cli+'src/cli.mjs');
 assert(/const version='[^']+';/.test(command),'CLI version changed shape; review concurrent changes');
 command=command.replace(/const version='[^']+';/,`const version='${version}';`);
 command=command.replace(/Manta Core [0-9A-Za-z.-]+ \/ Dashboard [0-9A-Za-z.-]+/,`Manta Core ${version} / Dashboard ${version}`);
 stage(cli+'src/cli.mjs',command);
 for(const file of ['application/package.json','application/apps/backend/package.json']){
  stage(cli+file,json(versionReferences(JSON.parse(read(cli+file)),version)));
 }
 // Locks bind the actual new TARs. No previous archive integrity is relabelled.
 const suffixes=['','-backend'];
 if(composition==='sales-desk-approvals')suffixes.push('-approvals','-approvals-backend','-sales-desk-approvals','-sales-desk-approvals-backend');
 if(['sales-desk','sales-desk-approvals'].includes(composition))suffixes.push('-sales-desk','-sales-desk-backend');
 if(composition===undefined)suffixes.push('-all','-all-backend');
 for(const starter of ['manta','forge'])for(const suffix of suffixes){
  const file=cli+`application/locks/${starter}${suffix}.json`;
  stage(file,json(versionLock(JSON.parse(read(file)),version,archives,{pendingArchives:!archives})));
 }
 // Do not write after a concurrent editor changed any input used to calculate this patch.
 if(apply){for(const row of changes)assert.equal(read(row.file),row.before,`Concurrent edit: ${row.file}`);for(const row of changes)writeFileSync(resolve(root,row.file),row.after);}
 return {version,applied:apply,archivesBound:!!archives,locksPendingExactNewArchives:!archives,nativeCompositionQualificationRequired:true,changes:changes.map(({file,beforeSha256,afterSha256})=>({file,beforeSha256,afterSha256})),next:archives?'Review metadata/archive bindings; regenerate changed composition graphs with native npm, rebuild CLI bundles/vendor/provenance and repack CLI; qualify exact new locks and cold consumers.':composition==='core'?'Repack Core and Dashboard before binding the four Core locks.':composition==='sales-desk'?'Repack Core, Dashboard and Sales Proposals, then regenerate the eight Core and Sales Desk locks.':'Repack nine workspace plugins and external Bank/Documents after their own metadata update, then rerun with --archives before building CLI. No new archive or publication is claimed.'};
}

if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const args=process.argv.slice(2),version=args.shift();let repository=process.cwd(),archivesManifest,composition,apply=false;
 while(args.length){const option=args.shift();if(option==='--composition')composition=args.shift()??'';else if(option==='--apply')apply=true;else if(option==='--repository')repository=args.shift();else if(option==='--archives')archivesManifest=resolve(args.shift());else throw Error('Unknown option: '+option);}
 console.log(JSON.stringify(prepareVersion(repository,version,{archivesManifest,composition,apply}),null,2));
}

import test from 'node:test';
import assert from 'node:assert/strict';
import {validateAuditPayload} from './qa-candidate-audit.mjs';
const version='1.1.0-beta.1';
const owned=['@mantajs/core','@mantajs/dashboard'];
function payload(){return{schemaVersion:1,version,artifacts:owned.map(name=>({name,version,integrity:'sha512-'+Buffer.alloc(64).toString('base64')})),graphs:['manta-core-frontend','manta-core-backend','forge-core-frontend','forge-core-backend'].map(name=>{
 const dependencies=Object.fromEntries(owned.map(n=>[n,version]));
 const backend={name:'backend',version:'0.0.0',dependencies},packageJson={name:'qa',version:'0.0.0',private:true,workspaces:['apps/*']};
 const workspaces={'apps/backend/package.json':backend};if(!name.endsWith('-backend'))workspaces['apps/storefront/package.json']={name:'storefront',version:'0.0.0'};
 const packages={'':packageJson,'apps/backend':backend};if(workspaces['apps/storefront/package.json'])packages['apps/storefront']=workspaces['apps/storefront/package.json'];
 for(const n of Object.keys(dependencies))packages['node_modules/'+n]={version,resolved:'https://registry.npmjs.org/'+n+'/-/package.tgz',integrity:'sha512-'+Buffer.alloc(64).toString('base64')};
 return{name,packageJson,workspaces,packageLock:{lockfileVersion:3,packages}};
})};}
test('accepts four exact native composition graphs without changing their bytes',()=>{const p=payload(),before=JSON.stringify(p);assert.equal(validateAuditPayload(p,version).length,4);assert.equal(JSON.stringify(p),before);});
test('rejects missing/duplicate graphs, wrong release and missing suite members',()=>{
 for(const mutate of [p=>p.graphs.pop(),p=>p.graphs[1]=p.graphs[0],p=>p.version='1.1.0-alpha.2',p=>delete p.graphs[2].packageLock.packages['node_modules/@mantajs/dashboard'],p=>p.graphs[0].packageLock.packages['node_modules/@mantajs/core'].version='1.1.0-alpha.2']){const p=payload();mutate(p);assert.throws(()=>validateAuditPayload(p,version));}
 assert.throws(()=>validateAuditPayload(payload(),'2.0.0'));
});
test('refuses workspace path escape, external registry and file resolutions',()=>{
 for(const mutate of [p=>p.graphs[0].workspaces['../../escape/package.json']={},p=>p.graphs[0].packageLock.packages['node_modules/@mantajs/core'].resolved='https://other.example/package.tgz',p=>p.graphs[0].packageLock.packages['node_modules/@mantajs/core'].resolved='file:/private/token',p=>p.graphs[0].packageLock.packages['node_modules/link']={link:true,resolved:'../../escape'}]){const p=payload();mutate(p);assert.throws(()=>validateAuditPayload(p,version));}
});
test('rejects a workspace manifest inconsistent with the native lock',()=>{const p=payload();p.graphs[0].workspaces['apps/backend/package.json']={name:'backend',version:'0.0.0',dependencies:{}};assert.throws(()=>validateAuditPayload(p,version));});

test('accepts only exact owned vendor TARs with their qualified integrity',()=>{const p=payload();for(const g of p.graphs)for(const[n,e]of Object.entries(g.packageLock.packages))if(n.startsWith('node_modules/@mantajs/'))e.resolved='file:vendor/'+n.slice('node_modules/'.length).replace('@','').replace('/','-')+'-'+version+'.tgz';assert.equal(validateAuditPayload(p,version).length,4);for(const mutate of [x=>x.graphs[0].packageLock.packages['node_modules/@mantajs/core'].resolved='file:vendor/../core.tgz',x=>x.graphs[0].packageLock.packages['node_modules/@mantajs/core'].integrity='sha512-wrong',x=>x.graphs[0].packageLock.packages['node_modules/external']={version:'1.0.0',resolved:'file:vendor/external.tgz'}]){const x=structuredClone(p);mutate(x);assert.throws(()=>validateAuditPayload(x,version));}});

test('requires only the Core and Dashboard archives and rejects extra packages and aliases',()=>{
 const missing=payload();missing.artifacts=missing.artifacts.filter(a=>a.name!=='@mantajs/dashboard');assert.throws(()=>validateAuditPayload(missing,version));
 for(const change of [
  p=>p.graphs[0].name='manta-all-frontend',
  p=>p.artifacts.push({...p.artifacts[0],name:'@mantajs/quotation'}),
  p=>p.graphs[0].packageLock.packages['node_modules/alias']={name:'@mantajs/quotation'},
  p=>p.graphs[0].packageLock.packages['node_modules/alias']={optionalDependencies:{other:'npm:@mantajs/quotation@1'}},
  p=>p.graphs[0].packageLock.packages['apps/backend/node_modules/@mantajs/core']=p.graphs[0].packageLock.packages['node_modules/@mantajs/core']
 ]){const p=payload();change(p);assert.throws(()=>validateAuditPayload(p,version));}
 for(const name of ['@mantajs/approvals','@mantajs/purchase-rules']){const p=payload(),g=p.graphs.find(x=>x.name==='manta-core-backend');g.workspaces['apps/backend/package.json'].dependencies[name]=version;g.packageLock.packages['node_modules/'+name]={version,resolved:'https://registry.npmjs.org/'+name+'/-/package.tgz',integrity:'sha512-'+Buffer.alloc(64).toString('base64')};assert.throws(()=>validateAuditPayload(p,version));}
});
test('beta 2 candidate and consumer block moderate advisories while beta 1 keeps the previous threshold',async()=>{
 const {auditLevel,assertProductionAudit}=await import('./qa-cli-consumer.mjs');
 const {candidateAuditArguments}=await import('./qa-candidate-audit.mjs');
 const summary={moderate:1,high:0,critical:0},next='1.1.0-beta.2';
 assert.equal(auditLevel(next),'moderate');
 assert.equal(auditLevel(version),'high');
 assert.ok(candidateAuditArguments(next).includes('--audit-level=moderate'));
 assert.ok(candidateAuditArguments(version).includes('--audit-level=high'));
 assert.doesNotThrow(()=>assertProductionAudit(summary,version));
 assert.throws(()=>assertProductionAudit(summary,next));
 for(const key of ['high','critical'])assert.throws(()=>assertProductionAudit({...summary,moderate:0,[key]:1},next));
 assert.doesNotThrow(()=>assertProductionAudit({...summary,moderate:0},next));
});

test('beta 5 requires both complete sets of graphs with Sales Desk isolated',()=>{
 const next='1.1.0-beta.5';
 const p=JSON.parse(JSON.stringify(payload()).replaceAll(version,next));
 assert.throws(()=>validateAuditPayload(p,next));
 const plugin='@mantajs/sales-proposals';
 const artifact={...p.artifacts[0],name:plugin};
 p.artifacts.push(artifact);
 const desk=structuredClone(p.graphs);
 for(const graph of desk){
  graph.name=graph.name.replace('-core-','-sales-desk-');
  graph.workspaces['apps/backend/package.json'].dependencies[plugin]=next;
  graph.packageLock.packages['apps/backend'].dependencies[plugin]=next;
  graph.packageLock.packages['node_modules/'+plugin]={version:next,integrity:artifact.integrity,resolved:'file:vendor/mantajs-sales-proposals-'+next+'.tgz'};
 }
 p.graphs.push(...desk);
 assert.equal(validateAuditPayload(p,next).length,8);
 for(const mutate of [
  x=>x.graphs.pop(),
  x=>x.artifacts.pop(),
  x=>delete x.graphs[4].packageLock.packages['node_modules/'+plugin],
  x=>x.graphs[0].packageLock.packages['node_modules/'+plugin]=x.graphs[4].packageLock.packages['node_modules/'+plugin],
 ]){const x=structuredClone(p);mutate(x);assert.throws(()=>validateAuditPayload(x,next));}
});

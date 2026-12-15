import test from 'node:test';
import assert from 'node:assert/strict';
import {validateAuditPayload} from './qa-candidate-audit.mjs';
const version='1.1.0-alpha.3';
const owned=['core','dashboard','quotation','sales-proposals','purchase-rules','company-credit','lists','approvals','sales-representative','bank-transfer','documents'].map(x=>'@mantajs/'+x);
const launch=owned.filter(name=>!['@mantajs/approvals','@mantajs/purchase-rules'].includes(name));
function payload(){return{schemaVersion:1,version,artifacts:owned.map(name=>({name,version,integrity:'sha512-'+Buffer.alloc(64).toString('base64')})),graphs:['manta-core-frontend','manta-core-backend','manta-all-frontend','manta-all-backend','forge-core-frontend','forge-core-backend','forge-all-frontend','forge-all-backend'].map(name=>{
 const dependencies=Object.fromEntries((name.includes('-all')?launch:launch.slice(0,2)).map(n=>[n,version]));
 const backend={name:'backend',version:'0.0.0',dependencies},packageJson={name:'qa',version:'0.0.0',private:true,workspaces:['apps/*']};
 const workspaces={'apps/backend/package.json':backend};if(!name.endsWith('-backend'))workspaces['apps/storefront/package.json']={name:'storefront',version:'0.0.0'};
 const packages={'':packageJson,'apps/backend':backend};if(workspaces['apps/storefront/package.json'])packages['apps/storefront']=workspaces['apps/storefront/package.json'];
 for(const n of Object.keys(dependencies))packages['node_modules/'+n]={version,resolved:'https://registry.npmjs.org/'+n+'/-/package.tgz',integrity:'sha512-'+Buffer.alloc(64).toString('base64')};
 return{name,packageJson,workspaces,packageLock:{lockfileVersion:3,packages}};
})};}
test('accepts eight exact native composition graphs without changing their bytes',()=>{const p=payload(),before=JSON.stringify(p);assert.equal(validateAuditPayload(p,version).length,8);assert.equal(JSON.stringify(p),before);});
test('rejects missing/duplicate graphs, wrong release and missing suite members',()=>{
 for(const mutate of [p=>p.graphs.pop(),p=>p.graphs[1]=p.graphs[0],p=>p.version='1.1.0-alpha.2',p=>delete p.graphs[2].packageLock.packages['node_modules/@mantajs/lists'],p=>p.graphs[0].packageLock.packages['node_modules/@mantajs/core'].version='1.1.0-alpha.2']){const p=payload();mutate(p);assert.throws(()=>validateAuditPayload(p,version));}
 assert.throws(()=>validateAuditPayload(payload(),'2.0.0'));
});
test('refuses workspace path escape, external registry and file resolutions',()=>{
 for(const mutate of [p=>p.graphs[0].workspaces['../../escape/package.json']={},p=>p.graphs[0].packageLock.packages['node_modules/@mantajs/core'].resolved='https://other.example/package.tgz',p=>p.graphs[0].packageLock.packages['node_modules/@mantajs/core'].resolved='file:/private/token',p=>p.graphs[0].packageLock.packages['node_modules/link']={link:true,resolved:'../../escape'}]){const p=payload();mutate(p);assert.throws(()=>validateAuditPayload(p,version));}
});
test('rejects a workspace manifest inconsistent with the native lock',()=>{const p=payload();p.graphs[0].workspaces['apps/backend/package.json']={name:'backend',version:'0.0.0',dependencies:{}};assert.throws(()=>validateAuditPayload(p,version));});

test('accepts only exact owned vendor TARs with their qualified integrity',()=>{const p=payload();for(const g of p.graphs)for(const[n,e]of Object.entries(g.packageLock.packages))if(n.startsWith('node_modules/@mantajs/'))e.resolved='file:vendor/'+n.slice('node_modules/'.length).replace('@','').replace('/','-')+'-'+version+'.tgz';assert.equal(validateAuditPayload(p,version).length,8);for(const mutate of [x=>x.graphs[0].packageLock.packages['node_modules/@mantajs/core'].resolved='file:vendor/../core.tgz',x=>x.graphs[0].packageLock.packages['node_modules/@mantajs/core'].integrity='sha512-wrong',x=>x.graphs[0].packageLock.packages['node_modules/external']={version:'1.0.0',resolved:'file:vendor/external.tgz'}]){const x=structuredClone(p);mutate(x);assert.throws(()=>validateAuditPayload(x,version));}});

test('requires the full library catalogue while excluding deferred plugins from launch graphs',()=>{
 const missing=payload();missing.artifacts=missing.artifacts.filter(a=>a.name!=='@mantajs/approvals');assert.throws(()=>validateAuditPayload(missing,version));
 for(const name of ['@mantajs/approvals','@mantajs/purchase-rules']){const p=payload(),g=p.graphs.find(x=>x.name==='manta-all-backend');g.workspaces['apps/backend/package.json'].dependencies[name]=version;g.packageLock.packages['node_modules/'+name]={version,resolved:'https://registry.npmjs.org/'+name+'/-/package.tgz',integrity:'sha512-'+Buffer.alloc(64).toString('base64')};assert.throws(()=>validateAuditPayload(p,version));}
});

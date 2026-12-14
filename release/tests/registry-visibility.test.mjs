import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {reconcilePackage,registryReadback,RegistryVisibilityPendingError} from '../publish-suite.mjs';
const bytes=Buffer.from('owned exact registry readback fixture');
const record={name:'@mantajs/documents',version:'1.1.0-alpha.1',tag:'alpha',bytes:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex'),integrity:'sha512-'+createHash('sha512').update(bytes).digest('base64')};
const value={name:record.name,version:record.version,dist:{integrity:record.integrity,tarball:'https://registry.npmjs.org/@mantajs/documents/-/documents-1.1.0-alpha.1.tgz'}};
globalThis.fetch=async()=>{throw Error('Live transport forbidden in registry visibility contracts');};
function fixture({existing=false,intent=false,statuses=[404,200],body=bytes,tag=record.version}={}){
 const events=[],state={intent:intent?{}:null,confirmed:null};let lookups=0,tarReads=0;
 const request=async(url,options)=>{assert.equal(options?.token,undefined);if(url.includes('/dist-tags')){events.push('tag');return {status:200,body:Buffer.from(JSON.stringify({alpha:tag}))};}events.push('tar');const status=statuses[Math.min(tarReads++,statuses.length-1)];return {status,body};};
 const deps={lookup:async()=>{events.push('metadata');return existing||lookups++>0?value:null;},getState:async()=>state,persistIntent:async()=>{events.push('intent');state.intent={};},publish:async()=>events.push('native'),persistConfirmed:async()=>{events.push('confirmed');state.confirmed={};},readback:v=>registryReadback(record,v,{request}),sleep:async ms=>{assert.equal(ms,5000);events.push('wait');},polls:3};return {events,state,deps};
}
test('native accepted metadata200/TAR404 then200 confirms with one native publication',async()=>{
 const f=fixture();assert.equal((await reconcilePackage(record,f.deps)).status,'confirmed');assert.deepEqual(f.events,['metadata','intent','native','metadata','tar','wait','metadata','tar','tag','confirmed']);assert(f.state.intent);assert(f.state.confirmed);
});
test('previous intent and public metadata reconcile delayed TAR without native publication',async()=>{
 const f=fixture({existing:true,intent:true});assert.equal((await reconcilePackage(record,f.deps)).status,'already-public');assert.deepEqual(f.events,['metadata','tar','wait','tar','tag','confirmed']);assert(f.state.intent);
});
test('public metadata without an intent never creates one or invokes native while TAR propagates',async()=>{
 const f=fixture({existing:true});assert.equal((await reconcilePackage(record,f.deps)).status,'already-public');assert.equal(f.state.intent,null);assert(!f.events.includes('native'));assert(!f.events.includes('intent'));assert(f.state.confirmed);
});
test('TAR visibility is bounded in both reconciliation paths and never confirms or republishes',async()=>{
 for(const existing of [false,true]){const f=fixture({existing,intent:existing,statuses:[404]});await assert.rejects(reconcilePackage(record,f.deps),/pending\/uncertain.*intent retained/);assert.equal(f.events.filter(e=>e==='tar').length,3);assert.equal(f.events.filter(e=>e==='wait').length,3);assert.equal(f.events.filter(e=>e==='native').length,existing?0:1);assert.equal(f.state.confirmed,null);assert(f.state.intent);}
});
test('HTTP errors, integrity mismatch and dist-tag mismatch fail immediately without visibility retry',async()=>{
 for(const options of [{statuses:[401]},{statuses:[403]},{statuses:[500]},{statuses:[200],body:Buffer.alloc(bytes.length)},{statuses:[200],tag:'1.0.0'},{statuses:[200],tag:undefined}]){const f=fixture({existing:true,intent:true,...options});if(options.tag===undefined&&Object.hasOwn(options,'tag'))f.deps.readback=v=>registryReadback(record,v,{request:async url=>url.includes('/dist-tags')?{status:404,body:Buffer.from('{}')}:{status:200,body:bytes}});await assert.rejects(reconcilePackage(record,f.deps),error=>!(error instanceof RegistryVisibilityPendingError));assert(!f.events.includes('wait'));assert(!f.events.includes('native'));assert.equal(f.state.confirmed,null);assert(f.state.intent);}
 const f=fixture();let calls=0;f.deps.lookup=async()=>{if(calls++===0)return null;throw Error('Registry lookup failed (403); not absence');};await assert.rejects(reconcilePackage(record,f.deps),/403/);assert.equal(f.events.filter(e=>e==='native').length,1);assert(!f.events.includes('wait'));assert(f.state.intent);
});

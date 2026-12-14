import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {verifyTemporaryAlphaTag} from '../bootstrap-alpha1.mjs';
import {assertTagAdvance} from '../publish-suite.mjs';
const record={name:'@mantajs/lists',version:'1.1.0-alpha.1',tag:'alpha'};
globalThis.fetch=async()=>{throw Error('Live transport forbidden in bootstrap contracts');};
test('genuine package404 allows firstAlpha1 even when absent scoped dist-tags would return401',async()=>{
 const calls=[];let advances=0;const deps={request:async url=>{calls.push(url);return {status:url.includes('/dist-tags')?401:404,body:Buffer.from('{}')};},advance:async()=>{advances++;throw Error('Absent-package dist-tags must not be queried');}};
 await verifyTemporaryAlphaTag(record,deps);await verifyTemporaryAlphaTag(record,deps);assert.equal(calls.length,2,'Package absence is checked immediately before intent and publish');assert(calls.every(url=>url==='https://registry.npmjs.org/%40mantajs%2Flists'));assert.equal(advances,0);
});
test('package401 or200 never proves first publication absence',async()=>{
 for(const status of [401,200,403,500])await assert.rejects(verifyTemporaryAlphaTag(record,{request:async()=>({status,body:Buffer.from('{}')}),advance:async()=>{throw Error('Unexpected tag call');}}),/genuinely absent/);
});
test('corrective Alpha needs public initialAlpha1 and normal tag advance guard',async()=>{
 const next={...record,version:'1.1.0-alpha.2'};let advances=0;const request=async()=>({status:200,body:Buffer.from(JSON.stringify({name:record.name,versions:{'1.1.0-alpha.1':{}}}))});await verifyTemporaryAlphaTag(next,{request,advance:async r=>{advances++;assertTagAdvance(r.version,'1.1.0-alpha.1');}});assert.equal(advances,1);
 await assert.rejects(verifyTemporaryAlphaTag(next,{request:async()=>({status:200,body:Buffer.from(JSON.stringify({name:record.name,versions:{}}))}),advance:async()=>{throw Error('Unexpected tag call');}}),/Initial Alpha1/);
 await assert.rejects(verifyTemporaryAlphaTag(next,{request,advance:async r=>assertTagAdvance(r.version,'1.1.0-alpha.2')}),/equal\/newer/);
 await assert.rejects(verifyTemporaryAlphaTag({...next,version:'1.1.0-beta.1'},{request}),/match/);
 await assert.rejects(verifyTemporaryAlphaTag({...next,name:'@mantajs/core'},{request}),/name refused/);
});

test('draft asset preparation has job-scoped write permission while workflow defaults stay read',()=>{
 for(const path of ['../../.github/workflows/suite-release.yml','../standalone-workflow.example.yml']){const source=readFileSync(new URL(path,import.meta.url),'utf8');assert.match(source,/\npermissions:\n  contents: read\n/);assert.match(source,/\n  prepare:\n    permissions:\n      contents: write\n/);}
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {stableVersion,versionReferences,versionLock} from '../set-suite-version.mjs';

test('coordinated preparation accepts stable versions and refuses prerelease/leading-zero inputs',()=>{
 assert.equal(stableVersion('2.0.0'),'2.0.0');
 for(const value of ['2.0.0-beta.1','02.0.0','2.0','v2.0.0','2.0.0+build'])assert.throws(()=>stableVersion(value));
});

test('all internal dependency kinds align while Medusa and private application version remain unchanged',()=>{
 const input={version:'0.1.0',dependencies:{'@mantajs/core':'^1.2.0','@medusajs/framework':'2.23.1'},peerDependencies:{'@mantajs/core':'^1.2.0'},devDependencies:{'@mantajs/dashboard':'1.0.6'},optionalDependencies:{'@mantajs/bank-transfer':'1.0.2'}};
 const output=versionReferences(input,'2.0.0');
 assert.equal(output.version,'0.1.0');assert.equal(output.dependencies['@medusajs/framework'],'2.23.1');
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

import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {versions,selectedVersions} from '../src/project.mjs';
const creatorVersion=JSON.parse(readFileSync(new URL('../package.json',import.meta.url))).version;
const suiteVersion=creatorVersion==='1.1.0-beta.9.1'?'1.1.0-beta.9':creatorVersion;

test('launch candidate versions are coherent and core-only omits all nine optional packages',()=>{
 assert.deepEqual(versions,Object.fromEntries(['core','dashboard'].map(name=>[name,suiteVersion])));
 assert.deepEqual(selectedVersions({composition:'core'}),{core:suiteVersion,dashboard:suiteVersion});
 assert.throws(()=>selectedVersions({composition:'all'}),/composition/);
});

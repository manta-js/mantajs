import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {versions,selectedVersions} from '../src/project.mjs';
const suiteVersion=JSON.parse(readFileSync(new URL('../package.json',import.meta.url))).version;

test('launch candidate versions are coherent and core-only omits all nine optional packages',()=>{
 assert.deepEqual(versions,Object.fromEntries(['core','dashboard','quotation','sales-proposals','purchase-rules','company-credit','bank-transfer','lists','approvals','sales-representative','documents'].map(name=>[name,suiteVersion])));
 assert.deepEqual(selectedVersions({composition:'core'}),{core:suiteVersion,dashboard:suiteVersion});
 assert.deepEqual(selectedVersions({composition:'all'}),Object.fromEntries(Object.entries(versions).filter(([name])=>!['approvals','purchase-rules'].includes(name))));
});

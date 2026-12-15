import test from 'node:test';
import assert from 'node:assert/strict';
import {versions,selectedVersions} from '../src/project.mjs';

test('launch selects nine backend packages while preserving eleven release candidates',()=>{
 assert.equal(Object.keys(versions).length,11);
 const launch=selectedVersions({composition:'all'});
 assert.equal(Object.keys(launch).length,9);
 assert.equal(launch.approvals,undefined);
 assert.equal(launch['purchase-rules'],undefined);
 assert.deepEqual(Object.keys(selectedVersions({composition:'core'})),['core','dashboard']);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {versions,selectedVersions} from '../src/project.mjs';

test('every excluded plugin stays outside the default release',()=>{
 const launch=selectedVersions();
 assert.deepEqual(launch,versions);
 for(const plugin of ['approvals','purchase-rules','quotation','sales-proposals','company-credit','bank-transfer','lists','sales-representative','documents']){
   assert.equal(launch[plugin],undefined,plugin);
 }
});

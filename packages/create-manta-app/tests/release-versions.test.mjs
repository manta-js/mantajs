import test from 'node:test';
import assert from 'node:assert/strict';
import {versions,selectedVersions} from '../src/project.mjs';

test('launch candidate versions are coherent and core-only omits all eight optional packages',()=>{
 assert.deepEqual(versions,{core:'1.2.0',dashboard:'1.0.6',quotation:'1.0.1','sales-proposals':'1.0.1','purchase-rules':'2.0.0','company-credit':'0.1.0','bank-transfer':'1.0.2',lists:'0.1.0',approvals:'0.1.0','sales-representative':'0.1.0'});
 assert.deepEqual(selectedVersions({composition:'core'}),{core:'1.2.0',dashboard:'1.0.6'});
 assert.deepEqual(selectedVersions({composition:'all'}),versions);
});

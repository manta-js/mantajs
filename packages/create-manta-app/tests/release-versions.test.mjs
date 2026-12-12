import test from 'node:test';
import assert from 'node:assert/strict';
import {versions,selectedVersions} from '../src/project.mjs';

test('launch candidate versions are coherent and core-only omits all optional packages',()=>{
 assert.deepEqual(versions,{core:'1.1.0',dashboard:'1.0.6',quotation:'1.0.1','sales-proposals':'1.0.1','purchase-rules':'1.0.0','company-credit':'0.1.0','bank-transfer':'1.0.1',documents:'0.6.3'});
 assert.deepEqual(selectedVersions({composition:'core'}),{core:'1.1.0',dashboard:'1.0.6'});
 assert.deepEqual(selectedVersions({composition:'all'}),versions);
});

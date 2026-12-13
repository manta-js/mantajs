import test from 'node:test';
import assert from 'node:assert/strict';
import {versions,selectedVersions} from '../src/project.mjs';
import {mantaPlugins} from '../application/apps/backend/src/lib/manta-plugins.ts';

test('all composition includes V2 plugins while Core-only remains independent',()=>{
 for(const name of ['lists','approvals','sales-representative'])assert.equal(versions[name],'0.1.0');
 assert.equal(versions.core,'1.2.0');
 assert.equal(versions['purchase-rules'],'2.0.0');
 for(const name of ['lists','approvals','sales-representative'])assert.equal(name in selectedVersions({composition:'core'}),false);
 assert.deepEqual(selectedVersions({composition:'all'}),versions);
});
test('V2 plugin flags register modules explicitly without duplicate extension injection',()=>{
 const plugins=mantaPlugins({MANTA_LISTS:'true',MANTA_APPROVALS:'true',MANTA_SALES_REPRESENTATIVE:'true'},()=>{throw Error('Self registering plugins do not need a separate factory')});
 assert.deepEqual(plugins.map(plugin=>plugin.resolve),['@mantajs/core','@mantajs/lists','@mantajs/approvals','@mantajs/sales-representative']);
 assert.deepEqual(plugins[0].options.extensions,[]);
 assert.deepEqual(mantaPlugins({MANTA_LISTS:'false',MANTA_APPROVALS:'false',MANTA_SALES_REPRESENTATIVE:'false'}).map(plugin=>plugin.resolve),['@mantajs/core']);
 for(const key of ['MANTA_LISTS','MANTA_APPROVALS','MANTA_SALES_REPRESENTATIVE'])assert.throws(()=>mantaPlugins({[key]:'yes'}),/true or false/);
});

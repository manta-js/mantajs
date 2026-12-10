import {test} from 'node:test';
import assert from 'node:assert/strict';
import {cp,mkdtemp,readFile,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
test('upstream provenance gate accepts the exact fork origin and refuses an altered raw source',async()=>{
 const root=await mkdtemp(path.join(tmpdir(),'manta-upstream-'));
 for(const name of ['UPSTREAM.json','scripts','src','upstream'])await cp(new URL(`../${name}`,import.meta.url),path.join(root,name),{recursive:true});
 const run=()=>spawnSync(process.execPath,[path.join(root,'scripts/check-upstream.mjs')],{encoding:'utf8'});
 assert.equal(run().status,0);
 const file=path.join(root,'upstream/medusa-v2.23.1/src/utils/create-db.ts.txt');
 await writeFile(file,(await readFile(file,'utf8'))+'\n');
 const changed=run();assert.notEqual(changed.status,0);assert.match(changed.stderr,/snapshot changed/);
});

import {readFile,lstat} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('../',import.meta.url));
const upstream=JSON.parse(await readFile(path.join(root,'UPSTREAM.json'),'utf8'));
if(!/^[a-f0-9]{40}$/.test(upstream.commit)||upstream.version!=='2.23.1')throw new Error('Review and record the upstream creator version.');
for(const [snapshot,source]of Object.entries(upstream.rawSources)){
 const file=path.resolve(root,'upstream/medusa-v2.23.1',snapshot);
 if(!file.startsWith(path.join(root,'upstream/medusa-v2.23.1')+path.sep))throw new Error('Invalid upstream snapshot path.');
 const bytes=await readFile(file);
 const sha=createHash('sha256').update(bytes).digest('hex');
 const blob=createHash('sha1').update(`blob ${bytes.length}\0`).update(bytes).digest('hex');
 if(sha!==source.sha256||blob!==source.gitBlobSha)throw new Error(`Upstream snapshot changed: ${snapshot}`);
}
for(const active of Object.keys(upstream.activeFork))if(!(await lstat(path.join(root,active))).isFile())throw new Error('Active fork module is missing.');
console.log(`Upstream creator ${upstream.version} / ${upstream.commit} provenance verified.`);

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,writeFile,readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {setTimeout as pause} from 'node:timers/promises';
import {openExternalUrl} from '../src/open-browser.mjs';
test('interrupt bounds a noncooperative OS browser launcher without hanging shutdown',async()=>{
 const cwd=await mkdtemp(path.join(tmpdir(),'manta-browser-'));
 const marker=path.join(cwd,'pid');
 await writeFile(path.join(cwd,'xdg-open'),`#!${process.execPath}\nimport {writeFileSync} from 'node:fs';process.on('SIGTERM',()=>{});writeFileSync(process.env.MARKER,String(process.pid));setInterval(()=>{},1000);`,{mode:0o755});
 await writeFile(path.join(cwd,'package.json'),'{"type":"module"}');
 const controller=new AbortController();const started=Date.now();
 const opening=openExternalUrl('http://localhost:8000',{signal:controller.signal,timeout:5000,env:{...process.env,PATH:cwd+path.delimiter+process.env.PATH,MARKER:marker}});
 let pid;
 for(let i=0;i<30;i++){try{pid=Number(await readFile(marker,'utf8'));break;}catch{}await pause(20);}
 assert.ok(pid,'launcher started');controller.abort();await opening;
 assert.ok(Date.now()-started<2500,'shutdown is bounded');
 await pause(40);assert.throws(()=>process.kill(pid,0),{code:'ESRCH'});
});

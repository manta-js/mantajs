import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, cpSync, writeFileSync, readFileSync, existsSync, rmSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const delay = ms => new Promise(resolve=>setTimeout(resolve,ms));
function alive(pid) {try {return !/^\d+ \(.+\) Z /.test(readFileSync(`/proc/${pid}/stat`,'utf8'));}catch{return false;}}
test('dev stops server process groups even if npm exits before a server ignores SIGTERM', {timeout:10000}, async()=>{
const dir=mkdtempSync(path.join(tmpdir(),'manta-dev-'));
let child;const pids=[];
try {
 mkdirSync(path.join(dir,'scripts'));
 for(const name of ['backend','storefront']){mkdirSync(path.join(dir,'apps',name),{recursive:true});writeFileSync(path.join(dir,'apps',name,'package.json'),'{}');}
 cpSync(fileURLToPath(new URL('../scripts/dev.mjs',import.meta.url)),path.join(dir,'scripts/dev.mjs'));
 const pidFile=path.join(dir,'pids');
 const ignored=path.join(dir,'server.mjs');
 writeFileSync(ignored,`import fs from 'node:fs';process.on('SIGTERM',()=>{});fs.appendFileSync(${JSON.stringify(pidFile)},process.pid+'\\n');setInterval(()=>{},1000);`);
 writeFileSync(path.join(dir,'npm'),`#!${process.execPath}\nimport {spawn} from 'node:child_process';spawn(process.execPath,[${JSON.stringify(ignored)}],{stdio:'ignore'});setInterval(()=>{},1000);`,{mode:0o755});
 child=spawn(process.execPath,[path.join(dir,'scripts/dev.mjs')],{env:{...process.env,BANK_TRANSFER_CONTEXT_SECRET:'unrelated',PATH:dir+':'+process.env.PATH},stdio:'ignore'});
 const exit=new Promise(resolve=>child.once('exit',resolve));
 for(let i=0;i<80;i++) {if(existsSync(pidFile)){const found=readFileSync(pidFile,'utf8').trim().split('\n').map(Number);if(found.length===2){pids.push(...found);break;}}await delay(25);}
 assert.equal(pids.length,2,'both child servers started');child.kill('SIGTERM');await exit;
 for(let i=0;i<20&&pids.some(alive);i++)await delay(25);
 assert.ok(pids.every(pid=>!alive(pid)),'server descendants were killed');
} finally {child?.kill('SIGKILL');for(const pid of pids)try{process.kill(pid,'SIGKILL');}catch{}rmSync(dir,{recursive:true,force:true});}
});

test('backend-only dev starts exactly one workspace and shuts it down', {timeout:10000}, async()=>{
 const dir=mkdtempSync(path.join(tmpdir(),'manta-dev-backend-'));let child;
 try {
  mkdirSync(path.join(dir,'scripts'));mkdirSync(path.join(dir,'apps/backend'),{recursive:true});
  cpSync(fileURLToPath(new URL('../scripts/dev.mjs',import.meta.url)),path.join(dir,'scripts/dev.mjs'));
  writeFileSync(path.join(dir,'package.json'),'{"type":"module"}');
  const trace=path.join(dir,'trace');
  writeFileSync(path.join(dir,'npm'),`#!${process.execPath}\nimport fs from 'node:fs';fs.appendFileSync(${JSON.stringify(trace)},JSON.stringify(process.argv.slice(2))+'\\n');if(process.env.BANK_TRANSFER_CONTEXT_SECRET)fs.writeFileSync(${JSON.stringify(path.join(dir,'bank-leak'))},'leaked');setInterval(()=>{},1000);`,{mode:0o755});
  child=spawn(process.execPath,[path.join(dir,'scripts/dev.mjs')],{env:{...process.env,BANK_TRANSFER_CONTEXT_SECRET:'unrelated',PATH:dir+':'+process.env.PATH},stdio:'ignore'});
  const exit=new Promise(resolve=>child.once('exit',resolve));
  for(let i=0;i<80&&!existsSync(trace);i++)await delay(25);
  assert.deepEqual(readFileSync(trace,'utf8').trim().split('\n').map(JSON.parse),[['run','dev','--workspace','apps/backend']]);
  assert.equal(existsSync(path.join(dir,'bank-leak')),false);
  child.kill('SIGTERM');await exit;
 } finally {child?.kill('SIGKILL');rmSync(dir,{recursive:true,force:true});}
});

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,readdir,rm,stat,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {spawn} from 'node:child_process';
import {run} from '../src/process.mjs';
const moduleUrl=new URL('../src/process.mjs',import.meta.url).href;
async function workspace(t){const cwd=await mkdtemp(path.join(tmpdir(),'manta-diagnostics-test-'));t.after(()=>rm(cwd,{recursive:true,force:true}));return cwd;}
async function failure(promise){try{await promise;assert.fail('expected failure');}catch(error){return error;}}
test('real child exit preserves stage, exit code and stderr privately, with no raw terminal output',async t=>{
 const cwd=await workspace(t),logDir=path.join(cwd,'.starter/cli-logs');
 const secret='postgres://merchant:private-password@db/shop?token=invitation-private';
 const source=`import {run} from ${JSON.stringify(moduleUrl)};try{await run(process.execPath,['-e',${JSON.stringify(`process.stdout.write('stdout-fixture');process.stderr.write(${JSON.stringify(secret)});process.exitCode=17`)}],${JSON.stringify(cwd)},'Dependency installation',{logDir:${JSON.stringify(logDir)}})}catch(e){console.log(JSON.stringify({message:e.message,code:e.code,exitCode:e.exitCode,reason:e.reason,logPath:e.logPath}))}`;
 const child=spawn(process.execPath,['--input-type=module','-e',source],{stdio:['ignore','pipe','pipe']});
 let stdout='',stderr='';child.stdout.on('data',v=>stdout+=v);child.stderr.on('data',v=>stderr+=v);
 await new Promise((resolve,reject)=>{child.on('error',reject);child.on('close',resolve);});
 assert.equal(stderr,'');assert.ok(!stdout.includes(secret));
 const error=JSON.parse(stdout);assert.equal(error.code,17);assert.equal(error.exitCode,17);assert.equal(error.reason,'exit');
 assert.match(error.message,/Dependency installation.*exit code 17/);assert.ok(error.message.includes(error.logPath));
 const log=await readFile(error.logPath,'utf8');assert.ok(log.includes(secret));assert.ok(log.includes('stdout-fixture'));
 assert.equal((await stat(logDir)).mode&0o777,0o700);assert.equal((await stat(error.logPath)).mode&0o777,0o600);
});
test('successful child is quiet and creates no diagnostic directory',async t=>{
 const cwd=await workspace(t),logDir=path.join(cwd,'logs');
 await run(process.execPath,['-e',"console.log('success-private');console.error('success-stderr')"],cwd,'Success',{logDir});
 assert.deepEqual(await readdir(cwd),[]);
});
test('missing executable preserves original spawn cause and prerequisite code',async t=>{
 const cwd=await workspace(t);const error=await failure(run(path.join(cwd,'missing-command'),[],cwd,'npm prerequisite check',{logDir:path.join(cwd,'logs')}));
 assert.equal(error.code,'ENOENT');assert.equal(error.cause.code,'ENOENT');assert.equal(error.reason,'spawn');assert.match(error.message,/npm prerequisite check.*ENOENT/);assert.match(error.message,/prerequisites/);
});
test('failure without a project uses a private temporary diagnostic directory',async t=>{
 const cwd=await workspace(t);const error=await failure(run(process.execPath,['-e',"console.error('preproject-fixture');process.exit(3)"],cwd,'Prerequisite'));
 t.after(()=>rm(path.dirname(error.logPath),{recursive:true,force:true}));
 assert.ok((await readFile(error.logPath,'utf8')).includes('preproject-fixture'));
 assert.equal((await stat(path.dirname(error.logPath))).mode&0o777,0o700);
});
test('large child output retains a bounded tail, including its final cause',async t=>{
 const cwd=await workspace(t);const error=await failure(run(process.execPath,['-e',"process.stdout.write('A'.repeat(400000),()=>process.stderr.write('FINAL-CAUSE',()=>process.exit(17)))"],cwd,'Install',{logDir:path.join(cwd,'logs')}));
 const log=await readFile(error.logPath);assert.ok(log.length<=132000);assert.ok(log.includes(Buffer.from('FINAL-CAUSE')));assert.match(log.toString(),/truncated/);
});
test('timeout is distinguished from external interruption and releases signal listeners',async t=>{
 const cwd=await workspace(t),before=[process.listenerCount('SIGINT'),process.listenerCount('SIGTERM')];
 const error=await failure(run(process.execPath,['-e','setInterval(()=>{},1000)'],cwd,'Slow stage',{timeout:150,logDir:path.join(cwd,'logs')}));
 assert.equal(error.reason,'timeout');assert.equal(error.code,'ETIMEDOUT');assert.match(error.message,/timed out.*150/);
 assert.deepEqual([process.listenerCount('SIGINT'),process.listenerCount('SIGTERM')],before);
});
test('Ctrl+C kills resistant grandchildren and is reported as interruption, never timeout',async t=>{
 const cwd=await workspace(t),marker=path.join(cwd,'grandchild.pid'),ready=path.join(cwd,'ready');
 const descendant=`const fs=require('node:fs');process.on('SIGINT',()=>{});process.on('SIGTERM',()=>{});fs.writeFileSync(${JSON.stringify(marker)},String(process.pid));setInterval(()=>{},1000)`;
 const worker=`const {spawn}=require('node:child_process');const fs=require('node:fs');process.on('SIGINT',()=>process.exit(0));spawn(process.execPath,['-e',${JSON.stringify(descendant)}],{stdio:'inherit'});fs.writeFileSync(${JSON.stringify(ready)},'ready');setInterval(()=>{},1000)`;
 const wrapper=`import {run} from ${JSON.stringify(moduleUrl)};try{await run(process.execPath,['-e',${JSON.stringify(worker)}],${JSON.stringify(cwd)},'Servers',{logDir:${JSON.stringify(path.join(cwd,'logs'))},timeout:10000})}catch(e){console.log(JSON.stringify({reason:e.reason,code:e.code,signal:e.signal,message:e.message}))}`;
 const child=spawn(process.execPath,['--input-type=module','-e',wrapper],{stdio:['ignore','pipe','pipe']});let output='',errors='';child.stdout.on('data',v=>output+=v);child.stderr.on('data',v=>errors+=v);
 const closed=new Promise((resolve,reject)=>{child.on('error',reject);child.on('close',resolve);});
 let grandchild;
 t.after(()=>{child.kill('SIGKILL');if(grandchild)try{process.kill(grandchild,'SIGKILL');}catch{}});
 for(let i=0;i<100;i++){try{grandchild=Number(await readFile(marker,'utf8'));break;}catch{await new Promise(r=>setTimeout(r,25));}}
 assert.ok(grandchild,'grandchild reached readiness');child.kill('SIGINT');await closed;
 assert.equal(errors,'');const error=JSON.parse(output);assert.equal(error.reason,'interrupted');assert.equal(error.code,'EINTR');assert.equal(error.signal,'SIGINT');assert.match(error.message,/interrupted.*SIGINT/);
 // Linux can briefly retain an adopted zombie; it must no longer execute.
 try{assert.match(await readFile(`/proc/${grandchild}/stat`,'utf8'),/\) Z /);}catch(error){if(error.code!=='ENOENT')throw error;}
});
test('unwritable diagnostic destination keeps the original exit failure',async t=>{
 const cwd=await workspace(t),blocked=path.join(cwd,'file');await writeFile(blocked,'occupied');
 const error=await failure(run(process.execPath,['-e','process.exit(17)'],cwd,'Install',{logDir:blocked}));
 assert.equal(error.exitCode,17);assert.equal(error.code,17);assert.match(error.message,/private diagnostic log could not be written/i);assert.ok(error.logError);
});
test('failed leader terminates resistant descendants while draining its final diagnostic',async t=>{
 const cwd=await workspace(t),marker=path.join(cwd,'descendant.pid');
 const descendant=`const fs=require('node:fs');process.on('SIGTERM',()=>{});fs.writeFileSync(${JSON.stringify(marker)},String(process.pid));setInterval(()=>{},1000)`;
 const leader=`const fs=require('node:fs');require('node:child_process').spawn(process.execPath,['-e',${JSON.stringify(descendant)}],{stdio:'inherit'});const wait=setInterval(()=>{if(fs.existsSync(${JSON.stringify(marker)})){clearInterval(wait);process.stderr.write('leader-final-cause',()=>process.exit(17));}},10)`;
 let pid;t.after(async()=>{try{pid??=Number(await readFile(marker,'utf8'));process.kill(pid,'SIGKILL');}catch{}});
 const start=Date.now();
 const error=await failure(run(process.execPath,['-e',leader],cwd,'Install with descendant',{timeout:5000,logDir:path.join(cwd,'logs')}));
 assert.equal(error.reason,'exit');assert.equal(error.exitCode,17);assert.ok(Date.now()-start<3500,'failure must not wait for the full stage timeout');
 assert.ok((await readFile(error.logPath,'utf8')).includes('leader-final-cause'));
 pid=Number(await readFile(marker,'utf8'));
 try{assert.match(await readFile(`/proc/${pid}/stat`,'utf8'),/\) Z /);}catch(error){if(error.code!=='ENOENT')throw error;}
});

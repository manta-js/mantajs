import fs from 'node:fs/promises';import path from 'node:path';import {spawn} from 'node:child_process';
const states=JSON.parse(await fs.readFile('artifacts/starters/running.json','utf8'));
async function cmd(exe,args,cwd,env,log){const f=await fs.open(log,'w');const p=spawn(exe,args,{cwd,env:{...process.env,...env},stdio:['ignore',f.fd,f.fd]});const code=await new Promise(r=>p.on('exit',r));await f.close();if(code)throw Error(log+' failed');}
for(const s of states){
 await fs.cp('starters/shared/backend/src',s.dir+'/src',{recursive:true});await fs.copyFile('starters/shared/test.mjs',s.dir+'/test.mjs');
 const l=await fs.open(`artifacts/starters/${s.id}-runtime.log`,'a');const server=spawn(process.execPath,[s.dir+'/node_modules/@medusajs/cli/cli.js','start','--types','--host','127.0.0.1','--port',String(s.backendPort)],{cwd:s.dir,detached:true,stdio:['ignore',l.fd,l.fd]});server.unref();await l.close();s.pid=server.pid;
 for(let n=0;n<160;n++){try{if((await fetch('http://127.0.0.1:'+s.backendPort+'/health')).ok)break;}catch{}await new Promise(r=>setTimeout(r,250));}
 await fs.writeFile('artifacts/starters/running.json',JSON.stringify(states,null,2));
 try{await cmd(process.execPath,['test.mjs'],s.dir,{BACKEND_URL:'http://127.0.0.1:'+s.backendPort,STARTER_RECEIPT:path.resolve('artifacts/starters/'+s.id+'-proof.json')},`artifacts/starters/${s.id}-qualification.log`);console.log('PASS standalone HTTP',s.id);
 if(s.id==='professional-supplier'){await cmd(process.execPath,['scripts/verify-starter-quotes.mjs'],process.cwd(),{},'artifacts/starters/quotes-qualification.log');console.log('PASS shared bilateral quotes');}
 }finally{process.kill(-server.pid,'SIGTERM');}
}

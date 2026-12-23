import {spawn} from 'node:child_process';
import {chmod,lstat,mkdir,mkdtemp,open} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
const OUTPUT_LIMIT=128*1024;
async function writeDiagnostic(logDir,output,summary,truncated){
  const directory=logDir??await mkdtemp(path.join(tmpdir(),'manta-cli-logs-'));
  await mkdir(directory,{recursive:true,mode:0o700});
  if(!(await lstat(directory)).isDirectory())throw new Error('Diagnostic destination is not a directory');
  await chmod(directory,0o700);
  const file=path.join(directory,`${Date.now()}-${randomUUID()}.log`);
  const handle=await open(file,'wx',0o600);
  try{await handle.chmod(0o600);await handle.writeFile(Buffer.concat([Buffer.from(`Manta CLI private diagnostic\n${summary}\n${truncated?'Output truncated to the final 128 KiB.\n':''}--- child stdout/stderr ---\n`),output]));}
  finally{await handle.close();}
  return file;
}
// Manta adaptation of the upstream process-manager lifecycle: keep one process
// group per stage and bound interruption even when grandchildren ignore TERM.
// Child output may contain credentials: retain only a bounded tail in memory,
// and write it to a private file on failure, never to the terminal.
export async function run(command,args,cwd,stage,{interactive=false,timeout=600000,env=process.env,logDir}={}) {
  return new Promise((resolve,reject)=>{
    const child=spawn(command,args,{cwd,env,stdio:interactive?'inherit':['ignore','pipe','pipe'],shell:false,detached:true});
    let reason,interruption,spawnError,escalation,timer,settled=false,output=Buffer.alloc(0),truncated=false;
    const capture=chunk=>{
      if(chunk.length>=OUTPUT_LIMIT){truncated=truncated||output.length>0||chunk.length>OUTPUT_LIMIT;output=chunk.subarray(chunk.length-OUTPUT_LIMIT);}
      else{const combined=Buffer.concat([output,chunk]);if(combined.length>OUTPUT_LIMIT)truncated=true;output=combined.subarray(Math.max(0,combined.length-OUTPUT_LIMIT));}
    };
    child.stdout?.on('data',capture);child.stderr?.on('data',capture);
    const kill=signal=>{
      if(!child.pid)return;
      try{process.kill(-child.pid,signal);}catch(error){if(error.code!=='ESRCH')try{child.kill(signal);}catch{}}
    };
    const stop=(kind,signal)=>{
      if(reason)return;
      reason=kind;interruption=signal;kill(signal);
      // Keep escalation after the leader exits: resistant grandchildren can
      // still own the stage's process group and its stdout/stderr pipes.
      escalation=setTimeout(()=>kill('SIGKILL'),1500);
    };
    timer=interactive?null:setTimeout(()=>stop('timeout','SIGTERM'),timeout);
    const sigint=()=>stop('interrupted','SIGINT'),sigterm=()=>stop('interrupted','SIGTERM');
    process.on('SIGINT',sigint);process.on('SIGTERM',sigterm);
    const clean=()=>{clearTimeout(timer);process.off('SIGINT',sigint);process.off('SIGTERM',sigterm);};
    child.once('error',error=>{spawnError=error;});
    child.once('exit',code=>{
      if(code===0||reason)return;
      // A failed leader can leave descendants holding its pipes open. Stop
      // that group now, preserving the original exit result while draining.
      reason='exit';kill('SIGTERM');escalation=setTimeout(()=>kill('SIGKILL'),1500);
    });
    // close, unlike exit, guarantees the final stderr data has been consumed.
    child.once('close',async(exitCode,signal)=>{
      if(settled)return;settled=true;clean();
      if(escalation&&child.pid)try{process.kill(-child.pid,0);}catch(error){if(error.code==='ESRCH')clearTimeout(escalation);}
      if(exitCode===0&&!reason&&!spawnError){clearTimeout(escalation);resolve();return;}
      const failureReason=reason??(spawnError?'spawn':'exit');
      const code=failureReason==='timeout'?'ETIMEDOUT':failureReason==='interrupted'?'EINTR':spawnError?.code??exitCode??'ERR_CHILD_SIGNAL';
      const detail=failureReason==='timeout'?`timed out after ${timeout} ms`:failureReason==='interrupted'?`interrupted by ${interruption}`:spawnError?`could not start (${code}). Check prerequisites`:signal?`failed with signal ${signal}`:`failed with exit code ${exitCode}`;
      const summary=`${stage} ${detail}. Project files are preserved.`;
      const error=new Error(summary,spawnError?{cause:spawnError}:undefined);
      Object.assign(error,{stage,reason:failureReason,code,exitCode,signal:interruption??signal});
      try{error.logPath=await writeDiagnostic(logDir,output,summary,truncated);error.message+=` Private diagnostic log: ${error.logPath}`;}
      catch(logError){error.logError=logError;error.message+=' A private diagnostic log could not be written.';}
      reject(error);
    });
  });
}
export function projectEnvironment(input=process.env) {
  const env={...input};
  for(const key of Object.keys(env))if(/^(DATABASE_URL|REDIS_URL|JWT_SECRET|COOKIE_SECRET|COMMERCE_MODE|PORT|FRONTEND_PORT|PGPASSWORD|PGUSER|PGHOST|PGPORT|PGDATABASE)$/.test(key)||key.startsWith('STRIPE_')||key.startsWith('NEXT_PUBLIC_STRIPE_')||key.startsWith('BANK_TRANSFER_')||key.startsWith('REDIS_')||key.startsWith('MANTA_')||key.startsWith('STARTER_')||key.startsWith('POSTGRES_')||key.startsWith('COMPOSE_')||key.endsWith('_CORS'))delete env[key];
  return env;
}

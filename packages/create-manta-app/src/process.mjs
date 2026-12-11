import {spawn} from 'node:child_process';
// Manta adaptation of the upstream process-manager lifecycle: keep one process
// group per stage and bound interruption even when grandchildren ignore TERM.
export async function run(command,args,cwd,stage,{interactive=false,timeout=600000,env=process.env}={}) {
  return new Promise((resolve,reject)=>{
    const child=spawn(command,args,{cwd,env,stdio:interactive?'inherit':'ignore',shell:false,detached:true});
    let aborted=false;
    const kill=signal=>{try {process.kill(-child.pid,signal);}catch(error){if(error.code!=='ESRCH')child.kill(signal);}};
    const stop=signal=>{if(aborted)return;aborted=true;kill(signal);setTimeout(()=>kill('SIGKILL'),1500);};
    const timer=interactive?null:setTimeout(()=>stop('SIGTERM'),timeout);
    const sigint=()=>stop('SIGINT'),sigterm=()=>stop('SIGTERM');
    process.on('SIGINT',sigint);process.on('SIGTERM',sigterm);
    const clean=()=>{clearTimeout(timer);process.off('SIGINT',sigint);process.off('SIGTERM',sigterm);};
    child.once('error',()=>{clean();reject(new Error(`${stage} could not start. Check prerequisites. Project files are preserved.`));});
    child.once('exit',code=>{clean();if(code===0&&!aborted)resolve();else reject(new Error(`${stage} failed. Project files are preserved. Resume from the project README; check registry versions, database access and ports.`));});
  });
}
export function projectEnvironment(input=process.env) {
  const env={...input};
  for(const key of Object.keys(env))if(/^(DATABASE_URL|REDIS_URL|JWT_SECRET|COOKIE_SECRET|COMMERCE_MODE|PORT|FRONTEND_PORT|PGPASSWORD|PGUSER|PGHOST|PGPORT|PGDATABASE)$/.test(key)||key.startsWith('BANK_TRANSFER_')||key.startsWith('REDIS_')||key.startsWith('MANTA_')||key.startsWith('STARTER_')||key.startsWith('POSTGRES_')||key.startsWith('COMPOSE_')||key.endsWith('_CORS'))delete env[key];
  return env;
}

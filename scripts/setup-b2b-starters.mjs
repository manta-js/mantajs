import fs from 'node:fs/promises';import path from 'node:path';import {Client} from 'pg';import {createStarter,profiles} from './create-b2b-starter.mjs';import {spawn} from 'node:child_process';
const root=process.cwd();process.loadEnvFile('apps/core-demo/.env');const db=new URL(process.env.DATABASE_URL);if(!['127.0.0.1','localhost'].includes(db.hostname)||db.pathname!=='/medusa_b2b_core_demo')throw Error('Isolated local database required');
const out=path.join(root,'artifacts/starters');await fs.mkdir(out,{recursive:true});
async function run(args,cwd,log){const handle=await fs.open(log,'w');const p=spawn(process.execPath,[path.join(root,'node_modules/@medusajs/cli/cli.js'),...args],{cwd,env:{...process.env,DATABASE_URL:undefined,JWT_SECRET:undefined,COOKIE_SECRET:undefined,MEDUSA_DISABLE_TELEMETRY:'true'},stdio:['ignore',handle.fd,handle.fd]});const code=await new Promise(r=>p.on('exit',r));await handle.close();if(code)throw Error(args.join(' ')+' failed; '+log);}
const master=new Client({connectionString:db.toString().replace('/medusa_b2b_core_demo','/postgres')});await master.connect();
const states=[];
try{for(let i=0;i<profiles.length;i++){
 const p=profiles[i];const dest=path.join(out,p.id);
 let exists=false;try{await fs.access(dest);exists=true;}catch{}
 const state=exists?{id:p.id,dir:dest,backendPort:9201+i,frontPort:8301+i}:await createStarter(p.id,dest,{workspace:true,index:i});
 const target=new URL(db);target.pathname='/b2b_starter_'+p.id.replaceAll('-','_');
 const env=(await fs.readFile(path.join(dest,'.env'),'utf8')).replace(/^DATABASE_URL=.*$/m,'DATABASE_URL='+target.toString());await fs.writeFile(path.join(dest,'.env'),env,{mode:0o600});
 const name=target.pathname.slice(1);const found=await master.query('select 1 from pg_database where datname=$1',[name]);if(!found.rowCount)await master.query(`create database "${name}"`);
 await run(['db:migrate'],dest,path.join(out,p.id+'-migrate.log'));console.log('MIGRATED',p.id);
 await run(['exec','./src/scripts/seed.ts'],dest,path.join(out,p.id+'-seed.log'));console.log('SEEDED',p.id);states.push(state);
 await fs.writeFile(path.join(out,'runtimes.json'),JSON.stringify(states,null,2));
}}finally{await master.end();}

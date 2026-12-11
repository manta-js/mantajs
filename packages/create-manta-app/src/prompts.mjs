import {createInterface} from 'node:readline/promises';
import {Writable} from 'node:stream';
export async function withPrompts(callback) {
  let muted=false;
  const output=new Writable({write(chunk,encoding,done){if(!muted)process.stdout.write(chunk,encoding);done();}});
  const rl=createInterface({input:process.stdin,output,terminal:true,historySize:0});
  const question=async(label,{private:secret=false}={})=>{
    if(!secret)return (await rl.question(label)).trim();
    process.stdout.write(label);muted=true;
    try{return await rl.question('');}finally{muted=false;process.stdout.write('\n');}
  };
  try{return await callback(question);}finally{rl.close();}
}
export async function collect(options,supplied) {
  return withPrompts(async ask=>{
    if(!options.name)options.name=await ask('What is your Manta project named? ');
    if(!supplied.mode) {
      const answer=await ask('Commerce: 1) B2B only  2) B2B + B2C [1]: ');
      options.mode=answer==='2'?'mixed':answer==='1'||!answer?'b2b':answer;
    }
    if(!supplied.storefront&&!supplied['no-storefront']) {
      const answer=(await ask('Install a storefront? [Y/n]: ')).toLowerCase();
      if(!['','y','yes','n','no'].includes(answer))throw new Error('Answer yes or no for the storefront.');
      options.storefront=!['n','no'].includes(answer);
    }
    if(options.storefront&&!supplied.starter)options.starter=(await ask('Storefront: manta / forge [manta]: '))||'manta';
    if(!supplied.composition)options.composition=(await ask('Commerce extensions: all / core [all]: '))||'all';
    if(!supplied['admin-email'])options.adminEmail=(await ask('Merchant account email [admin@example.test]: '))||options.adminEmail;
    if(!supplied.database)options.database=(await ask(`PostgreSQL: local / external / docker [${options.database}]: `))||options.database;
    if(options.database==='external' && !options.databaseUrl && options.install && !options.skipDb)options.databaseUrl=await ask('PostgreSQL connection URL (hidden): ',{private:true});
    return options;
  });
}
export async function collectDatabaseCredentials() {
  return withPrompts(async ask=>({user:(await ask('PostgreSQL user [postgres]: '))||'postgres',password:await ask('PostgreSQL password (hidden): ',{private:true})}));
}

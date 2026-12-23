import {compositionFor} from './plugins.mjs';
import {createInterface} from 'node:readline/promises';
import {Writable} from 'node:stream';
import {select,multiselect} from './select.mjs';
export async function withPrompts(callback) {
  const question=async(label,{private:secret=false}={})=>{
    let muted=false;
    const output=new Writable({write(chunk,encoding,done){if(!muted)process.stdout.write(chunk,encoding);done();}});
    const rl=createInterface({input:process.stdin,output,terminal:true,historySize:0});
    const controller=new AbortController();
    rl.once('SIGINT',()=>controller.abort());
    try{
      if(secret){process.stdout.write(label);muted=true;}
      const answer=await rl.question(secret?'':label,{signal:controller.signal});
      return secret?answer:answer.trim();
    }catch(error){if(error.name==='AbortError')throw new Error('Setup cancelled.');throw error;}
    finally{muted=false;if(secret)process.stdout.write('\n');rl.close();}
  };
  question.select=select;
  question.multiselect=multiselect;
  return callback(question);
}
export async function collect(options,supplied) {
  return withPrompts(async ask=>{
    if(!options.name)options.name=await ask('What is your Manta project named? ');
    if(!supplied.mode)options.mode=await ask.select('Commerce mode',[
      {value:'b2b',label:'B2B only'},
      {value:'mixed',label:'B2B + B2C'},
    ],options.mode);
    if(!supplied['no-storefront']&&!supplied.starter){
      const choices=[
        ...(!supplied.storefront?[{value:'none',label:'No storefront — backend and Admin only'}]:[]),
        {value:'manta',label:'Manta — Fashion storefront'},
        {value:'forge',label:'Forge — Industrial storefront'},
      ];
      const choice=await ask.select('Storefront',choices,options.storefront?options.starter:'none');
      options.storefront=choice!=='none';options.starter=choice==='none'?'manta':choice;
    }
    if(!supplied.composition){
      const plugins=await ask.multiselect('B2B plugins',[
        {value:'sales-proposals',label:'Sales Proposal',description:'Send proposals, quote prices and help buyers with their carts.'},
        {value:'approvals',label:'Approvals',description:'Let company admins set spending limits, review purchases and complete checkout.'},
      ],['sales-proposals','approvals']);
      options.composition=compositionFor(plugins);
    }
    if(!supplied.stripe&&!supplied['no-stripe']){
      const providers=await ask.multiselect('Medusa plugins',[
        {value:'stripe',label:'Stripe (test mode)',description:'Add Stripe alongside the default provider. Uncheck for Medusa Payments on Cloud.'},
      ],['stripe']);
      options.stripe=providers.includes('stripe');
    }
    if(!supplied['admin-email'])options.adminEmail=(await ask('Merchant account email [admin@example.test]: '))||options.adminEmail;
    if(!supplied.database)options.database=await ask.select('PostgreSQL',[
      {value:'local',label:'Local PostgreSQL'},
      {value:'external',label:'External PostgreSQL — connection URL'},
      {value:'docker',label:'Docker — PostgreSQL and Redis'},
    ],options.database);
    if(options.database==='external' && !options.databaseUrl && options.install && !options.skipDb)options.databaseUrl=await ask('PostgreSQL connection URL (hidden): ',{private:true});
    return options;
  });
}
export async function collectDatabaseCredentials() {
  return withPrompts(async ask=>({user:(await ask('PostgreSQL user [postgres]: '))||'postgres',password:await ask('PostgreSQL password (hidden): ',{private:true})}));
}

import assert from 'node:assert/strict';
import test from 'node:test';
import {createServer} from 'node:http';
import {spawn} from 'node:child_process';
import {mkdtemp,readFile,writeFile,rm} from 'node:fs/promises';
import path from 'node:path';
import {tmpdir} from 'node:os';

const root=path.resolve(import.meta.dirname,'../../..');
const canonicalRecipe=path.join(root,'packages/core/docs/recipes/negotiation.mts');
const recipe=process.env.MANTA_RECIPE_TEST_EMITTED==='1'?canonicalRecipe.replace(/\.mts$/,'.mjs'):canonicalRecipe;
async function exercise(mode:'rfq'|'sales',failure?:'accept'|'verify'|'revocation-and-accept'){
 const directory=await mkdtemp(path.join(tmpdir(),'manta-public-restore-'));
 const token='A'.repeat(43),link='https://store.example/business-invitation?token='+token;
 const requests:{method:string;path:string}[]=[],proposition={id:'quote',revision:4,status:'confirmed',draft_order_id:'order',order_id:'order'};
 let active=true;
 const server=createServer(async(req,res)=>{
  const route=req.url??'',method=req.method??'GET';requests.push({method,path:route});
  const chunks:Buffer[]=[];for await(const chunk of req)chunks.push(Buffer.from(chunk));
  const body=chunks.length?JSON.parse(Buffer.concat(chunks).toString()):{};
  const send=(status:number,value:unknown)=>{res.writeHead(status,{'content-type':'application/json'});res.end(JSON.stringify(value));};
  if(route==='/store/customers/me')return send(200,{customer:{id:'customer'}});
  if(route==='/admin/b2b/companies/company/quotes/quote')return send(200,{proposition});
  if(route==='/admin/b2b/companies/company/buyers/customer'&&method==='DELETE'){active=false;return send(200,{});}
  if(route==='/admin/b2b/companies/company/buyers'&&method==='POST'){
   assert.equal(body.customer_id,'customer');
   return send(201,{mode:'invited',invitation:{id:'restore-invitation',status:'pending'},invitation_url:link,delivery:{status:'not_sent'}});
  }
  if(route==='/store/b2b/invitations/accept'&&method==='POST'){
   assert.equal(req.headers.authorization,'Bearer fixture-buyer');assert.deepEqual(body,{token});
   if(failure==='accept'||failure==='revocation-and-accept')return send(403,{type:'not_allowed',message:link+' '+token});
   active=failure!=='verify';return send(200,{company:{id:'company'},buyer:{active:true}});
  }
  if(route==='/store/b2b/companies/company')return send(active?200:403,active?{company:{id:'company'}}:{type:'not_allowed',message:link});
  if(route.startsWith('/store/b2b/companies/company/quotes/'))return send(active||failure==='revocation-and-accept'?200:403,active||failure==='revocation-and-accept'?{proposition}:{type:'not_allowed'});
  return send(404,{type:'not_found'});
 });
 await new Promise<void>(resolve=>server.listen(0,'127.0.0.1',resolve));
 const address=server.address();assert(address&&typeof address!=='string');
 try{
  const config=path.join(directory,'config.json'),state=path.join(directory,'state.json');
  await writeFile(config,JSON.stringify({company_id:'company',region_id:'region',sales_channel_id:'channel',shipping_address_id:'address',transaction_email:'fixture@example.test',shipping_phone:'0123456789',variant_id:'variant',shipping_option_id:'shipping',customer_id:'customer'}),{mode:0o600});
  await writeFile(state,JSON.stringify({mode,company_id:'company',checks:[],confirmed:true,proposition_id:'quote',draft_order_id:'order',revision:4,confirm_body:{revision:4}}),{mode:0o600});
  let stdout='',stderr='';
  const exit=await new Promise<number|null>((resolve,reject)=>{
   const child=spawn(process.execPath,['--experimental-strip-types',recipe,mode,'revocation',config,state],{env:{...process.env,BACKEND_URL:'http://127.0.0.1:'+address.port,ADMIN_TOKEN:'fixture-admin',CUSTOMER_TOKEN:'fixture-buyer',OTHER_CUSTOMER_TOKEN:'fixture-other',PUBLISHABLE_KEY:'fixture-publishable'},stdio:['ignore','pipe','pipe']});
   child.stdout.on('data',chunk=>{stdout+=chunk;});child.stderr.on('data',chunk=>{stderr+=chunk;});child.on('error',reject);child.on('exit',resolve);
  });
  return{exit,active,state:JSON.parse(await readFile(state,'utf8')),serialized:await readFile(state,'utf8'),stdout,stderr,token,link,requests};
 }finally{server.closeAllConnections();await new Promise<void>(resolve=>server.close(()=>resolve()));await rm(directory,{recursive:true,force:true});}
}
test('published negotiation recipes match the canonical Core recipe in every declared workspace',async()=>{
 const source=await readFile(canonicalRecipe);
 const {workspaces}=JSON.parse(await readFile(path.join(root,'package.json'),'utf8')) as {workspaces:string[]};
 assert.ok(workspaces.includes('packages/core'));
 assert.match(source.toString(),/membership_restore_required/);
 for(const name of ['quotation','sales-proposals'])if(workspaces.includes('packages/'+name))assert.deepEqual(await readFile(path.join(root,'packages',name,'docs/recipes/negotiation.mts')),source);
});
for(const mode of ['rfq','sales']as const){
 test(`${mode} restores actual access through pending invitation consent, not Admin grant`,async()=>{
  const result=await exercise(mode);assert.equal(result.exit,0);assert.equal(result.active,true);
  assert.equal(result.state.membership_restore_required,false);assert.equal(result.state.revoked_session_refused,true);
  const consent=result.requests.findIndex(r=>r.path==='/store/b2b/invitations/accept');assert(consent>=0);
  assert(result.requests.slice(consent+1).some(r=>r.method==='GET'&&r.path==='/store/b2b/companies/company'));
  for(const output of [result.serialized,result.stdout,result.stderr]){assert(!output.includes(result.token));assert(!output.includes(result.link));}
 });
 for(const failure of ['accept','verify']as const)test(`${mode} retains compensation state on ${failure} failure without leaking the private link`,async()=>{
  const result=await exercise(mode,failure);assert.notEqual(result.exit,0);assert.equal(result.state.membership_restore_required,true);
  assert.equal(result.state.membership_restore_invitation_id,'restore-invitation');
  for(const output of [result.serialized,result.stdout,result.stderr]){assert(!output.includes(result.token));assert(!output.includes(result.link));}
 });
}

for(const mode of ['rfq','sales']as const)test(`${mode} preserves both revocation and restoration failure phases`,async()=>{
 const result=await exercise(mode,'revocation-and-accept');
 assert.notEqual(result.exit,0);assert.equal(result.state.membership_restore_required,true);
 assert.equal(result.state.membership_restore_invitation_id,'restore-invitation');
 assert.match(result.stderr,/Revocation checks failed/);assert.match(result.stderr,/Membership restoration failed/);
 assert(result.requests.some(r=>r.path==='/store/b2b/invitations/accept'));
 for(const output of [result.serialized,result.stdout,result.stderr]){assert(!output.includes(result.token));assert(!output.includes(result.link));}
});

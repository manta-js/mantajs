import assert from 'node:assert/strict';
import {isRecordedHttpConsoleError} from './qa-error-classification.mjs';
import {createRequire} from 'node:module';
import {readFileSync,writeFileSync,mkdirSync,existsSync} from 'node:fs';
import {resolve,dirname} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';

// Runs the shipped UI against an isolated, installed Medusa application. API calls
// prepare fixtures or verify persisted effects; tested merchant actions use the UI.
const [fixturePath,evidencePath,flavor] = process.argv.slice(2);
assert.ok(fixturePath && evidencePath && ['core-native','core-dashboard'].includes(flavor));
const base=process.env.SUITE_BASE_URL;
assert.equal(new URL(base).hostname,'127.0.0.1','Only an isolated loopback fixture may be mutated');
const matrix=JSON.parse(readFileSync(process.env.ADMIN_JOURNEY_MATRIX||new URL('./admin-journeys.json',import.meta.url),'utf8'));
const fixture=JSON.parse(readFileSync(fixturePath,'utf8'));
const runId=`${flavor}-${Date.now()}`;
mkdirSync(evidencePath,{recursive:true});
const {chromium}=createRequire(process.env.SUITE_PLAYWRIGHT_PACKAGE)('@playwright/test');
const browser=await chromium.launch({executablePath:process.env.SUITE_CHROMIUM,args:['--no-sandbox']});
const context=await browser.newContext({viewport:{width:1440,height:1000}});
const page=await context.newPage();page.setDefaultTimeout(20000);
const receipt={status:'running',flavor,base,runId,started_at:new Date().toISOString(),scenarios:[],errors:[],console_errors:[],http_errors:[],notes:[],boundary:'Real installed packages, real native merchant login, actual backend business responses; explicit network-abort faults identified by their individual scenario.'};
const save=()=>writeFileSync(resolve(evidencePath,'USER_JOURNEYS.json'),JSON.stringify(receipt,null,2));
let activeCase=null;const requestCases=new WeakMap();
page.on('request',request=>requestCases.set(request,activeCase));
// Preserve diagnostics and continue independent cases if an observer promise is
// orphaned by a failed UI action. The recorded error always fails this run.
process.on('unhandledRejection',error=>{receipt.errors.push({case_id:activeCase,kind:'harness_unhandled_rejection',message:String(error?.stack||error)});save()});
page.on('console',message=>{if(message.type()==='error'){receipt.console_errors.push({case_id:activeCase,message:message.text(),location:message.location()});save()}});
page.on('crash',()=>{receipt.errors.push({case_id:activeCase,message:'Browser page crashed',url:page.url()});save()});
page.on('pageerror',error=>{receipt.errors.push({case_id:activeCase,message:error.message,url:page.url()});save()});
page.on('response',response=>{if(response.status()>=400){receipt.http_errors.push({case_id:requestCases.get(response.request())||activeCase,status:response.status(),method:response.request().method(),url:response.url()});save()}});
const expected=new Map(matrix.scenarios.map(row=>[row.id,row]));
const selectedDomains=process.env.ADMIN_JOURNEY_DOMAINS?.split(',').filter(Boolean);
receipt.selected_domains=selectedDomains||null;
const selected=(row)=>!selectedDomains||selectedDomains.includes(row.domain);
async function check(id,fn){
 assert.ok(expected.has(id),`Journey ${id} is not in the reviewed inventory`);
 const row=expected.get(id);
 if(!selected(row))return;
 if(!row.installations.includes(flavor)){receipt.notes.push({id,status:'not_applicable',reason:row.native_note||'Different Admin profile'});save();return}
 assert.ok(!receipt.scenarios.some(r=>r.id===id),`Journey ${id} executed twice`);
 const result={id,action:row.action,status:'running',started_at:new Date().toISOString()};receipt.scenarios.push(result);activeCase=id;save();
 try{
  const returned=await fn();result.status='passed';if(returned!==undefined)result.observation=returned;
 }catch(error){result.status='failed';result.error=String(error.stack||error)}
 result.url=page.url();result.finished_at=new Date().toISOString();
 if(result.status==='failed'){
  const snapshot=resolve(evidencePath,`${id}-failed.aria.yml`);
  try{writeFileSync(snapshot,await page.locator('body').ariaSnapshot());result.accessibility_snapshot=snapshot}catch(error){result.snapshot_error=error.message}
  const dom=resolve(evidencePath,`${id}-failed.dom.html`);
  try{writeFileSync(dom,await page.content());result.dom_snapshot=dom}catch(error){result.dom_snapshot_error=error.message}
 }
 await page.screenshot({path:resolve(evidencePath,`${id}-${result.status}.png`),fullPage:true,animations:'disabled'}).catch(error=>{result.screenshot_error=error.message});save();
 activeCase=null;console.log(`${flavor} ${id} ${result.status}`);
}
async function admin(path,method='GET',body){
 assert.ok(path.startsWith('/admin/'));
 const response=await context.request.fetch(base+path,{method,headers:{'content-type':'application/json'},...(body===undefined?{}:{data:body})});
 const text=await response.text();let data;try{data=JSON.parse(text)}catch{data={text:text.slice(0,200)}}
 if(!response.ok()){const error=new Error(`${method} ${path}: ${response.status()} ${JSON.stringify(data)}`);error.status=response.status();error.body=data;throw error}
 return data;
}
async function customerLogin(actor){
 const response=await context.request.post(base+'/auth/customer/emailpass',{data:{email:actor.email,password:actor.password}});
 assert.equal(response.status(),200,'Synthetic native customer login required');const data=await response.json();assert.ok(data.token);return data.token;
}
try{
 await page.goto(base+'/app/login');
 await page.locator('input[name=email]').fill(fixture.merchant.email);
 await page.locator('input[type=password]').fill(fixture.merchant.password);
 await page.getByRole('button',{name:/continue|log in|sign in/i}).click();
 await page.waitForURL(url=>!url.pathname.endsWith('/login'));
 assert.equal((await context.request.get(base+'/admin/users/me')).status(),200);
 await page.reload();assert.equal((await context.request.get(base+'/admin/users/me')).status(),200);
 receipt.login={status:'passed',method:'Native email/password form and persistent session after reload'};save();
 fixture.customer_tokens={alice:await customerLogin(fixture.alice),bob:await customerLogin(fixture.bob)};
 fixture.baseline_price=100;
 const args={page,base,admin,fixture,check,runId,flavor,assert};
 const directory=dirname(fileURLToPath(import.meta.url));
 for(const [name,entry]of [['admin-company-journeys.mjs','runCompanyJourneys'],['admin-commercial-journeys.mjs','runCommercialJourneys'],['admin-cart-boundary-journeys.mjs','runCartBoundaryJourneys'],['admin-order-journeys.mjs','runOrderJourneys'],['admin-reservation-journeys.mjs','runReservationJourneys'],['admin-customer-group-journeys.mjs','runCustomerGroupJourneys'],['admin-personal-commerce-journeys.mjs','runPersonalCommerceJourneys'],['admin-navigation-journeys.mjs','runNavigationJourneys']]){
  const path=resolve(directory,name);
  if(!existsSync(path)){receipt.notes.push({module:name,status:'not_run',reason:'Implementation not integrated yet'});save();continue}
  try{const module=await import(pathToFileURL(path).href);const notes=await module[entry](args);if(notes)receipt.notes.push({module:name,notes})}
  catch(error){receipt.notes.push({module:name,status:'failed',error:String(error.stack||error)});save()}
 }
 for(const row of matrix.scenarios){
  if(!row.installations.includes(flavor)||!selected(row))continue;
  if(!receipt.scenarios.some(r=>r.id===row.id))receipt.scenarios.push({id:row.id,action:row.action,status:'not_run',reason:'No executed UI evidence for this promised journey'});
 }
 const expectedUiErrors={
  'BUYER-02':{status:[422],path:/\/admin\/b2b\/companies\/[^/]+\/buyers\/create$/},
  'CART-04':{status:[409],path:/\/admin\/b2b\/carts\/[^/]+\/draft$/},
  'DRAFT-11':{status:[400],path:/\/admin\/b2b\/draft-orders\/[^/]+\/convert-to-order$/},
 };
 const deletions=new Map([['CAMPAIGN-05','/admin/b2b/campaigns/'],['PROMOTION-10','/admin/b2b/promotions/'],['PRICING-07','/admin/b2b/price-lists/'],['CUSTOMER-GROUP-04','/admin/customer-groups/']].flatMap(([id,prefix])=>{
  const row=receipt.scenarios.find(row=>row.id===id&&row.status==='passed');const observation=row?.observation;
  return observation?.expected_deleted_resource&&observation.deletion?.read_status===404&&observation.deletion.exited_detail ? [[id,prefix+observation.expected_deleted_resource]] : [];
 }));
 receipt.unexpected_http_errors=receipt.http_errors.filter(error=>{
  const rule=expectedUiErrors[error.case_id];
  if(rule&&rule.status.includes(error.status)&&rule.path.test(new URL(error.url).pathname))return false;
  return !(error.status===404&&error.method==='GET'&&new URL(error.url).pathname===deletions.get(error.case_id));
 });
 // The isolated runner cannot resolve this native public flag asset. Keep the
 // outage visible; it is neither a mocked business response nor a JS exception.
 receipt.external_asset_errors=receipt.console_errors.filter(error=>error.location?.url==='https://cdn.jsdelivr.net/gh/lipis/flag-icons/flags/4x3/fr.svg'&&error.message==='Failed to load resource: net::ERR_NAME_NOT_RESOLVED');
 receipt.expected_network_abort_errors=receipt.console_errors.filter(error=>{
  const row=receipt.scenarios.find(row=>row.id===error.case_id&&row.status==='passed');
  return ['DRAFT-10','ORDER-04'].includes(error.case_id)&&error.message==='Failed to load resource: net::ERR_FAILED'&&row?.observation?.expected_requestfailed===error.location?.url;
 });
 receipt.unexpected_console_errors=receipt.console_errors.filter(error=>!isRecordedHttpConsoleError(error,receipt.http_errors)&&!receipt.external_asset_errors.includes(error)&&!receipt.expected_network_abort_errors.includes(error));
 receipt.status=receipt.unexpected_console_errors.length===0&&receipt.unexpected_http_errors.length===0&&receipt.scenarios.every(r=>r.status==='passed')&&receipt.errors.length===0&&!receipt.notes.some(r=>['failed','not_run'].includes(r.status))?'passed':'incomplete';
}catch(error){receipt.status='failed';receipt.error=String(error.stack||error);save();throw error}
finally{receipt.finished_at=new Date().toISOString();save();await browser.close()}
console.log(`${flavor}: ${receipt.scenarios.filter(r=>r.status==='passed').length} passed, ${receipt.scenarios.filter(r=>r.status==='failed').length} failed, ${receipt.scenarios.filter(r=>r.status==='not_run').length} not run`);
if(receipt.status!=='passed')process.exitCode=1;

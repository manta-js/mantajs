// Node 24, built-ins only. Contract-derived candidate: run against an isolated host.
import assert from 'node:assert/strict';
import {readFileSync, writeFileSync, existsSync} from 'node:fs';
import {randomUUID} from 'node:crypto';
const [mode,command,configPath,statePath]=process.argv.slice(2);
assert.ok(['rfq','sales'].includes(mode),'mode: rfq|sales');
assert.ok(configPath && statePath,'node negotiation.mjs MODE COMMAND config.json state.json');
const c=JSON.parse(readFileSync(configPath,'utf8'));
for(const key of ['BACKEND_URL','ADMIN_TOKEN','CUSTOMER_TOKEN','OTHER_CUSTOMER_TOKEN','PUBLISHABLE_KEY']) assert.ok(process.env[key],`Missing ${key}`);
const base=process.env.BACKEND_URL.replace(/\/$/,'');
const state=existsSync(statePath)?JSON.parse(readFileSync(statePath,'utf8')):{mode,company_id:c.company_id,checks:[]};
assert.equal(state.mode,mode);assert.equal(state.company_id,c.company_id);
const save=()=>writeFileSync(statePath,JSON.stringify(state,null,2)+'\n',{mode:0o600});
const A=`/admin/b2b/companies/${encodeURIComponent(c.company_id)}`;
const S=`/store/b2b/companies/${encodeURIComponent(c.company_id)}`;
const id=value=>{assert.equal(typeof value,'string');assert.ok(value.length);return encodeURIComponent(value)};
function pOf(x){const p=x.proposition??x.quote;assert.ok(p?.id&&Number.isInteger(p.revision));return p}
function bind(p){state.proposition_id=p.id;state.revision=p.revision;const native=p.draft_order_id??p.draft_order?.id;assert.ok(native);if(state.draft_order_id)assert.equal(native,state.draft_order_id);state.draft_order_id=native;state.last_proposition=p;save();return p}
const ap=()=>`${A}/quotes/${id(state.proposition_id)}`;
const sp=()=>`${S}/quotes/${id(state.proposition_id)}`;
async function request(actor,method,path,body,extra={}){
 const token=process.env[actor==='admin'?'ADMIN_TOKEN':actor==='other'?'OTHER_CUSTOMER_TOKEN':'CUSTOMER_TOKEN'];
 const r=await fetch(base+path,{method,headers:{authorization:`Bearer ${token}`,'x-publishable-api-key':process.env.PUBLISHABLE_KEY,'content-type':'application/json',...extra},...(body===undefined?{}:{body:JSON.stringify(body)})});
 const data=await r.json().catch(()=>({}));state.checks.push({method,path,status:r.status,...(r.status>=400?{error:{type:data.type,code:data.code}}:{})});save();return {status:r.status,data,headers:r.headers};
}
async function ok(actor,method,path,body,extra){const r=await request(actor,method,path,body,extra);assert.ok(r.status>=200&&r.status<300,`${method} ${path}: ${r.status} ${JSON.stringify(r.data)}`);return r}
async function denied(actor,method,path,body,statuses=[403],extra){const r=await request(actor,method,path,body,extra);assert.ok(statuses.includes(r.status),`Expected refusal ${method} ${path}: ${r.status}`);assert.ok(!r.data.proposition&&!r.data.quote&&!r.data.order,'Refusal leaked a record');return r}
async function adminRead(){return bind(pOf((await ok('admin','GET',ap())).data))}
async function storeRead(){return pOf((await ok('buyer','GET',sp())).data)}
async function nativeWrite(suffix,body={},method='POST',revision=state.revision){
 const r=await ok('admin',method,`/admin/b2b/negotiations/${id(state.proposition_id)}/native/draft-orders/${id(state.draft_order_id)}${suffix}`,body,{'x-b2b-proposition-revision':String(revision)});
 assert.ok(Number.isInteger(r.data.proposition_revision));assert.equal(Number(r.headers.get('x-b2b-proposition-revision')),r.data.proposition_revision);state.revision=r.data.proposition_revision;save();return r.data;
}
async function editAndPublish(){
 const before=await adminRead();assert.ok(['requested','changes_requested'].includes(before.status));const stale=before.revision;
 const previousPublic=before.status==='changes_requested'?await storeRead():null;
 const native=(await ok('admin','GET',`/admin/b2b/negotiations/${id(before.id)}/native/orders/${id(state.draft_order_id)}?fields=id,items.*`)).data.order;
 const item=native.items.find(x=>x.variant_id===c.variant_id)??native.items[0];assert.ok(item?.id);
 await nativeWrite('/edit');
 const changing=before.status==='changes_requested';
 const nextQuantity=changing?(c.revised_quantity??(c.negotiated_quantity??3)+1):(c.negotiated_quantity??3);
 const nextPrice=changing?(c.revised_unit_price??24):(c.negotiated_unit_price??25);
 await nativeWrite(`/edit/items/item/${id(item.id)}`,{quantity:nextQuantity,unit_price:nextPrice});
 // requested/changes_requested is already unacceptable: this tests the state rule.
 // The separate negotiate prelude tests the pending edit guard on published state.
 const unacceptable=await denied('buyer','POST',sp()+'/confirm',{revision:stale},[400]);assert.equal(unacceptable.data.type,'invalid_data');
 await nativeWrite('/edit/request');await nativeWrite('/edit/confirm');
 const privateP=await adminRead();assert.equal(privateP.status,'draft');assert.ok(privateP.revision>stale);
 const savedItem=privateP.draft_order.items.find(x=>x.id===item.id);assert.ok(savedItem);assert.equal(Number(savedItem.quantity),nextQuantity);assert.equal(Number(savedItem.unit_price),nextPrice);
 const stalePublish=await denied('admin','POST',ap()+'/publish',{revision:stale},[400]);assert.equal(stalePublish.data.type,'invalid_data');
 const staleAccept=await denied('buyer','POST',sp()+'/confirm',{revision:stale},[400]);assert.equal(staleAccept.data.type,'invalid_data');
 await denied('admin','POST',`/admin/b2b/negotiations/${id(state.proposition_id)}/native/draft-orders/${id(state.draft_order_id)}/edit`,{},[409],{'x-b2b-proposition-revision':String(stale)});
 if(previousPublic){const privateStore=await storeRead();assert.deepEqual(privateStore.draft_order,previousPublic.draft_order);assert.notDeepEqual(privateP.draft_order.items,previousPublic.draft_order.items,'Private edit must contain a real terms change');state.private_terms_hidden=true;save();}
 bind(pOf((await ok('admin','POST',ap()+'/publish',{revision:privateP.revision})).data));assert.equal(state.last_proposition.status,'published');
 const publicP=await storeRead();assert.equal(publicP.revision,state.revision);state.last_stale_revision=stale;save();
}
if(command==='prepare'){
 assert.ok(!state.cart_id&&!state.draft_order_id&&!state.creation_inflight,'Already prepared or ambiguous creation: reconcile state; do not blindly rerun');
 state.creation_inflight=true;save();
 if(mode==='rfq'){
  const body={region_id:c.region_id,sales_channel_id:c.sales_channel_id,address_id:c.shipping_address_id,email:c.transaction_email,shipping_address:{phone:c.shipping_phone}};
  const cart=(await ok('buyer','POST',S+'/carts',body)).data.cart;assert.ok(cart?.id);state.cart_id=cart.id;save();
  await ok('buyer','POST',`${S}/carts/${id(cart.id)}/line-items`,{variant_id:c.variant_id,quantity:c.quantity??2});
  await ok('buyer','POST',`${S}/carts/${id(cart.id)}/shipping-methods`,{option_id:c.shipping_option_id});
 }else{
  const body={company_id:c.company_id,region_id:c.region_id,sales_channel_id:c.sales_channel_id,customer_id:c.customer_id,email:c.transaction_email,shipping_address_id:c.shipping_address_id,shipping_phone:c.shipping_phone,items:[{variant_id:c.variant_id,quantity:c.quantity??2,unit_price:c.initial_unit_price??30}],shipping_methods:[{name:c.shipping_name??'Synthetic delivery',shipping_option_id:c.shipping_option_id,amount:c.shipping_amount??0}]};
  const draft=(await ok('admin','POST','/admin/b2b/draft-orders',body)).data.draft_order;assert.ok(draft?.id);state.draft_order_id=draft.id;save();
 }
 state.creation_inflight=false;state.prepared=true;save();
}else if(command==='init'){
 assert.ok(state.prepared,'Run prepare or reconcile a prior creation first');assert.ok(!state.initialized,'Already initialized; continue with negotiate/confirm');
 if(mode==='rfq'){
  if(!state.transfer_body){
   const preview=(await ok('buyer','GET',`${S}/carts/${id(state.cart_id)}/transfer-preview`)).data;
   assert.equal(preview.eligible,true,JSON.stringify(preview.blockers));assert.ok(preview.fingerprint);
   state.fingerprint=preview.fingerprint;state.idempotency_key=`manta-doc-rfq:${randomUUID()}`;
   state.transfer_body={cart_id:state.cart_id,intent:'quote',expected_fingerprint:preview.fingerprint,message:'Please quote these quantities.'};save();
  }
  let r=await ok('buyer','POST',S+'/cart-transfers',state.transfer_body,{'Idempotency-Key':state.idempotency_key});
  state.transfer_id=r.data.transfer?.id;assert.ok(state.transfer_id);save();
  if(r.status===202){state.transfer_pending=true;save();console.log('Transfer processing: rerun init with this same state/body/key after Retry-After = '+r.headers.get('retry-after'));process.exit(0)}
  assert.ok([200,201].includes(r.status));assert.equal(r.data.transfer.status,'completed');assert.ok(r.data.transfer.proposition_id);state.proposition_id=r.data.transfer.proposition_id;state.transfer_pending=false;state.cart_pointer=r.data.cart_pointer;save();
  const replay=await ok('buyer','POST',S+'/cart-transfers',state.transfer_body,{'Idempotency-Key':state.idempotency_key});assert.equal(replay.status,200);assert.equal(replay.data.transfer.id,state.transfer_id);assert.equal(replay.data.transfer.proposition_id,state.proposition_id);
  const mismatch=await denied('buyer','POST',S+'/cart-transfers',{...state.transfer_body,message:'Changed body'},[422],{'Idempotency-Key':state.idempotency_key});
  assert.equal(mismatch.data.type,'duplicate_error');assert.equal(mismatch.data.code,'invalid_request_error');
  state.idempotency_mismatch_refused={status:mismatch.status,type:mismatch.data.type,code:mismatch.data.code};save();
  const p=await adminRead();assert.equal(p.origin,'customer');
  const cart=(await ok('buyer','GET',`${S}/carts/${id(state.cart_id)}`)).data.cart;assert.equal(cart.b2b_purchase_state,'transferred');
  await denied('buyer','POST',`${S}/carts/${id(state.cart_id)}`,{email:c.transaction_email},[409]);
  // Initial RFQ preparation, native save and publication.
  await editAndPublish();
 }else{
  const path=`/admin/b2b/draft-orders/${id(state.draft_order_id)}/proposal`;
  const observed=(await ok('admin','GET',path)).data;assert.ok(Number.isInteger(observed.draft_version));
  state.draft_version=observed.draft_version;state.share_body={draft_version:observed.draft_version,...(observed.proposition?{revision:observed.proposition.revision}:{})};save();
  // A deliberately different version is a negative test, never a successful version source.
  await denied('admin','POST',path,{...state.share_body,draft_version:observed.draft_version+1},[409]);
  bind(pOf((await ok('admin','POST',path,state.share_body)).data));assert.equal(state.last_proposition.origin,'merchant');assert.equal(state.last_proposition.status,'published');
 }
 state.initialized=true;save();
}else if(command==='negotiate'){
 assert.ok(state.initialized);const p=await storeRead();assert.equal(p.status,'published');
 const beforePending=await adminRead();
 await nativeWrite('/edit');
 await denied('buyer','POST',sp()+'/confirm',{revision:p.revision},[409]);
 const sharePath=`/admin/b2b/draft-orders/${id(state.draft_order_id)}/proposal`;
 const observedShare=(await ok('admin','GET',sharePath)).data;assert.ok(Number.isInteger(observedShare.draft_version));assert.equal(observedShare.proposition.revision,p.revision);
 await denied('admin','POST',sharePath,{draft_version:observedShare.draft_version,revision:observedShare.proposition.revision},[409]);
 await nativeWrite('/edit',{},'DELETE');
 const afterCancel=await adminRead();assert.equal(afterCancel.revision,beforePending.revision);assert.equal(afterCancel.status,beforePending.status);assert.equal(afterCancel.expires_at,beforePending.expires_at);
 const acceptableAgain=await storeRead();assert.equal(acceptableAgain.status,'published');assert.equal(acceptableAgain.revision,p.revision);assert.deepEqual(acceptableAgain.draft_order,p.draft_order);state.unchanged_public_snapshot_after_cancel=true;save();
 await ok('buyer','POST',sp()+'/messages',{revision:p.revision,text:'Can we revise the quantity and unit price?'});
 bind(pOf((await ok('buyer','POST',sp()+'/request-change',{revision:p.revision,message:'Please send revised terms.'})).data));
 assert.equal(state.last_proposition.status,'changes_requested');await editAndPublish();state.negotiated=true;save();
}else if(command==='confirm'){
 assert.ok(state.negotiated);const p=await storeRead();assert.ok(['published','confirmed'].includes(p.status));
 const before=await adminRead();
 await denied('other','GET',sp());await denied('other','POST',sp()+'/confirm',{revision:p.revision});
 const after=await adminRead();assert.equal(after.status,before.status);assert.equal(after.revision,before.revision);assert.equal(after.order_id??null,before.order_id??null);
 // This recipe uses Core + facade only. If Payment Options is installed, use its
 // observed current payment_code/payment_policy_version and a separate PSP recipe.
 const body=state.confirm_body??{revision:p.revision};state.confirm_body=body;save();
 const accepted=(await ok('buyer','POST',sp()+'/confirm',body)).data;assert.equal(accepted.order.id,state.draft_order_id);
 const countAfterAccept=(await ok('admin','GET','/admin/b2b/orders?limit=1')).data.count;
 const replay=(await ok('buyer','POST',sp()+'/confirm',body)).data;assert.equal(replay.order.id,state.draft_order_id);
 const countAfterReplay=(await ok('admin','GET','/admin/b2b/orders?limit=1')).data.count;assert.equal(countAfterReplay,countAfterAccept);state.replay_order_count_unchanged=true;
 const persisted=await adminRead();assert.equal(persisted.status,'confirmed');assert.equal(persisted.order_id,state.draft_order_id);
 const native=(await ok('admin','GET',`/admin/b2b/orders/${id(state.draft_order_id)}?fields=id,is_draft_order`)).data.order;assert.equal(native.id,state.draft_order_id);assert.equal(native.is_draft_order,false);
 state.same_native_order_verified=true;state.confirmed=true;save();
}else if(command==='revocation'){
 assert.ok(state.confirmed);const me=(await ok('buyer','GET','/store/customers/me')).data.customer;assert.equal(me.id,c.customer_id);
 const before=await adminRead();const path=`${A}/buyers/${id(me.id)}`;state.membership_restore_required=true;save();
 try{
  await ok('admin','DELETE',path);await denied('buyer','GET',sp());
  await denied('buyer','POST',sp()+'/confirm',state.confirm_body);
  const after=await adminRead();assert.equal(after.revision,before.revision);assert.equal(after.order_id,before.order_id);assert.equal(after.status,before.status);
  state.revoked_session_refused=true;save();
 }finally{
  await ok('admin','POST',A+'/buyers',{customer_id:me.id});state.membership_restore_required=false;save();
 }
}else throw new Error('COMMAND: prepare | init | negotiate | confirm | revocation');
console.log(JSON.stringify({mode,command,state:statePath,proposition_id:state.proposition_id,draft_order_id:state.draft_order_id,revision:state.revision,checks:state.checks.length}));

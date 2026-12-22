// Node 24, built-ins only. Contract-derived candidate: run against an isolated host.
import assert from 'node:assert/strict';
import {readFileSync, writeFileSync, existsSync} from 'node:fs';
import {randomUUID} from 'node:crypto';

type Actor = 'admin' | 'buyer' | 'other';
type Mode = 'rfq' | 'sales';
type Method = 'GET' | 'POST' | 'DELETE';
type ObjectData = Record<string, unknown>;
type Numeric = number | string;
interface Item extends ObjectData { id: string; variant_id?: string; quantity?: Numeric; unit_price?: Numeric }
interface Order extends ObjectData { id: string; items?: Item[]; is_draft_order?: boolean }
interface Proposition extends ObjectData {
 id: string; revision: number; status: string; origin?: string;
 draft_order_id?: string; draft_order?: Order; order_id?: string | null; expires_at?: string | null;
}
interface Cart extends ObjectData { id: string; b2b_purchase_state?: string }
interface Transfer extends ObjectData { id: string; status?: string; proposition_id?: string }
interface ApiData extends ObjectData {
 sales_proposal?: Proposition; order?: Order; draft_order?: Order;
 cart?: Cart; transfer?: Transfer; customer?: { id: string };
 draft_version?: number; proposition_revision?: number; eligible?: boolean; fingerprint?: string;
 count?: number; type?: string; code?: string;
}
interface ResponseData { status: number; data: ApiData; headers: Headers }
interface Check { method: Method; path: string; status: number; error?: { type?: string; code?: string } }
interface Config {
 company_id: string; region_id: string; sales_channel_id: string; shipping_address_id: string;
 transaction_email: string; shipping_phone: string; variant_id: string; shipping_option_id: string; customer_id: string;
 quantity?: number; initial_unit_price?: number; negotiated_quantity?: number; negotiated_unit_price?: number;
 revised_quantity?: number; revised_unit_price?: number; shipping_name?: string; shipping_amount?: number;
}
interface TransferBody { cart_id: string; intent: 'quote'; expected_fingerprint: string; message: string }
interface ShareBody { draft_version: number; revision?: number }
interface ConfirmBody { revision: number }
interface State {
 mode: Mode; company_id: string; checks: Check[];
 proposition_id?: string; draft_order_id?: string; cart_id?: string; revision?: number; last_proposition?: Proposition;
 transfer_id?: string; fingerprint?: string; idempotency_key?: string; transfer_body?: TransferBody; cart_pointer?: unknown;
 share_body?: ShareBody; confirm_body?: ConfirmBody; draft_version?: number; last_stale_revision?: number;
 idempotency_mismatch_refused?: { status: number; type?: string; code?: string };
 creation_inflight?: boolean; prepared?: boolean; initialized?: boolean; negotiated?: boolean; confirmed?: boolean;
 transfer_pending?: boolean; private_terms_hidden?: boolean; membership_restore_required?: boolean;
 unchanged_public_snapshot_after_cancel?: boolean; replay_order_count_unchanged?: boolean;
 revoked_session_refused?: boolean; same_native_order_verified?: boolean; membership_restore_invitation_id?: string;
}
function object(value: unknown, label: string): ObjectData {
 assert.ok(typeof value === 'object' && value !== null && !Array.isArray(value), `${label}: expected object`);
 return value as ObjectData;
}
function text(value: unknown, label: string): string {
 assert.ok(typeof value === 'string' && value.length > 0, `${label}: expected nonempty string`); return value;
}
function number(value: unknown, label: string, integer = false): number {
 assert.ok(typeof value === 'number' && Number.isFinite(value) && (!integer || Number.isInteger(value)), `${label}: expected ${integer ? 'integer' : 'finite number'}`); return value;
}
function boolean(value: unknown, label: string): boolean {
 assert.ok(typeof value === 'boolean', `${label}: expected boolean`); return value;
}
function numeric(value: unknown, label: string): Numeric {
 assert.ok((typeof value === 'number' || typeof value === 'string') && String(value).trim().length > 0 && Number.isFinite(Number(value)), `${label}: expected numeric value`); return value;
}
function optional<T>(value: unknown, parse: (value: unknown) => T): T | undefined { return value === undefined || value === null ? undefined : parse(value) }
function parseOrder(value: unknown): Order {
 const data = object(value, 'order');
 const items = optional(data.items, value => {
  assert.ok(Array.isArray(value), 'order.items: expected array');
  return value.map(value => { const item = object(value, 'item'); return { ...item, id: text(item.id, 'item.id'), variant_id: optional(item.variant_id, v => text(v, 'item.variant_id')), quantity: optional(item.quantity, v => numeric(v, 'item.quantity')), unit_price: optional(item.unit_price, v => numeric(v, 'item.unit_price')) } });
 });
 return { ...data, id: text(data.id, 'order.id'), ...(items === undefined ? {} : { items }), ...(data.is_draft_order === undefined ? {} : { is_draft_order: boolean(data.is_draft_order, 'is_draft_order') }) };
}
function parseProposition(value: unknown): Proposition {
 const data = object(value, 'proposition');
 return { ...data, id: text(data.id, 'proposition.id'), revision: number(data.revision, 'proposition.revision', true), status: text(data.status, 'proposition.status'),
  origin: optional(data.origin, v => text(v, 'origin')), draft_order_id: optional(data.draft_order_id, v => text(v, 'draft_order_id')), draft_order: optional(data.draft_order, parseOrder),
  order_id: data.order_id === null ? null : optional(data.order_id, v => text(v, 'order_id')), expires_at: data.expires_at === null ? null : optional(data.expires_at, v => text(v, 'expires_at')) };
}
function parseApiData(value: unknown): ApiData {
 const data = object(value, 'response');
 return { ...data,
  sales_proposal: optional(data.sales_proposal, parseProposition), order: optional(data.order, parseOrder), draft_order: optional(data.draft_order, parseOrder),
  cart: optional(data.cart, value => { const cart = object(value, 'cart'); return { ...cart, id: text(cart.id, 'cart.id'), b2b_purchase_state: optional(required(cart,'cart').b2b_purchase_state, v => text(v, 'b2b_purchase_state')) } }),
  transfer: optional(data.transfer, value => { const transfer = object(value, 'transfer'); return { ...transfer, id: text(transfer.id, 'transfer.id'), status: optional(transfer.status, v => text(v, 'transfer.status')), proposition_id: optional(transfer.proposition_id, v => text(v, 'transfer.proposition_id')) } }),
  customer: optional(data.customer, value => { const customer = object(value, 'customer'); return { ...customer, id: text(customer.id, 'customer.id') } }),
  draft_version: optional(data.draft_version, v => number(v, 'draft_version', true)), proposition_revision: optional(data.proposition_revision, v => number(v, 'proposition_revision', true)),
  eligible: optional(data.eligible, v => boolean(v, 'eligible')), fingerprint: optional(data.fingerprint, v => text(v, 'fingerprint')), count: optional(data.count, v => number(v, 'count', true)),
  type: optional(data.type, v => text(v, 'type')), code: optional(data.code, v => text(v, 'code')) };
}
function parseConfig(value: unknown): Config {
 const data = object(value, 'config');
 return {
  company_id: text(data.company_id, 'company_id'), region_id: text(data.region_id, 'region_id'), sales_channel_id: text(data.sales_channel_id, 'sales_channel_id'), shipping_address_id: text(data.shipping_address_id, 'shipping_address_id'),
  transaction_email: text(data.transaction_email, 'transaction_email'), shipping_phone: text(data.shipping_phone, 'shipping_phone'), variant_id: text(data.variant_id, 'variant_id'), shipping_option_id: text(data.shipping_option_id, 'shipping_option_id'), customer_id: text(data.customer_id, 'customer_id'),
  quantity: optional(data.quantity, v => number(v, 'quantity')), initial_unit_price: optional(data.initial_unit_price, v => number(v, 'initial_unit_price')), negotiated_quantity: optional(data.negotiated_quantity, v => number(v, 'negotiated_quantity')), negotiated_unit_price: optional(data.negotiated_unit_price, v => number(v, 'negotiated_unit_price')),
  revised_quantity: optional(data.revised_quantity, v => number(v, 'revised_quantity')), revised_unit_price: optional(data.revised_unit_price, v => number(v, 'revised_unit_price')), shipping_name: optional(data.shipping_name, v => text(v, 'shipping_name')), shipping_amount: optional(data.shipping_amount, v => number(v, 'shipping_amount')) };
}
function parseTransferBody(value: unknown): TransferBody {
 const data = object(value, 'transfer_body'); assert.equal(data.intent, 'quote');
 return { ...data, cart_id: text(data.cart_id, 'transfer_body.cart_id'), intent: 'quote', expected_fingerprint: text(data.expected_fingerprint, 'expected_fingerprint'), message: text(data.message, 'message') };
}
function parseShareBody(value: unknown): ShareBody { const data = object(value, 'share_body'); return { ...data, draft_version: number(data.draft_version, 'draft_version', true), revision: optional(data.revision, v => number(v, 'revision', true)) } }
function parseState(value: unknown): State {
 const data = object(value, 'state'); assert.ok(data.mode === 'rfq' || data.mode === 'sales', 'state.mode'); assert.ok(Array.isArray(data.checks), 'state.checks');
 const state: State = { ...data, mode: data.mode, company_id: text(data.company_id, 'state.company_id'), checks: data.checks.map(value => {
  const check = object(value, 'check'); assert.ok(check.method === 'GET' || check.method === 'POST' || check.method === 'DELETE', 'check.method');
  const error = optional(check.error, value => { const e = object(value, 'check.error'); return { type: optional(e.type, v => text(v, 'type')), code: optional(e.code, v => text(v, 'code')) } });
  return { method: check.method, path: text(check.path, 'check.path'), status: number(check.status, 'check.status', true), ...(error ? { error } : {}) };
 }) };
 for (const key of ['proposition_id', 'draft_order_id', 'cart_id', 'transfer_id', 'fingerprint', 'idempotency_key', 'membership_restore_invitation_id'] as const) state[key] = optional(data[key], v => text(v, `state.${key}`));
 for (const key of ['revision', 'draft_version', 'last_stale_revision'] as const) state[key] = optional(data[key], v => number(v, `state.${key}`, true));
 for (const key of ['creation_inflight', 'prepared', 'initialized', 'negotiated', 'confirmed', 'transfer_pending', 'private_terms_hidden', 'membership_restore_required', 'unchanged_public_snapshot_after_cancel', 'replay_order_count_unchanged', 'revoked_session_refused', 'same_native_order_verified'] as const) state[key] = optional(data[key], v => boolean(v, `state.${key}`));
 state.last_proposition = optional(data.last_proposition, parseProposition); state.transfer_body = optional(data.transfer_body, parseTransferBody); state.share_body = optional(data.share_body, parseShareBody);
 state.confirm_body = optional(data.confirm_body, value => { const body = object(value, 'confirm_body'); return { ...body, revision: number(body.revision, 'confirm_body.revision', true) } }); state.cart_pointer = data.cart_pointer;
 state.idempotency_mismatch_refused = optional(data.idempotency_mismatch_refused, value => { const e = object(value, 'idempotency_mismatch_refused'); return { status: number(e.status, 'status', true), type: optional(e.type, v => text(v, 'type')), code: optional(e.code, v => text(v, 'code')) } });
 return state;
}
function itemsOf(order: Order | undefined): Item[] { assert.ok(order?.items, 'Expected order items'); return order.items }
function required<T>(value: T | undefined, label: string): T { assert.ok(value !== undefined, `Missing ${label}`); return value }
function environment(name: string): string { return text(process.env[name], `Missing ${name}`) }

const [mode,command,configPath,statePath]=process.argv.slice(2);
assert.ok(mode === 'rfq' || mode === 'sales','mode: rfq|sales');
assert.ok(configPath && statePath,'node negotiation.mjs MODE COMMAND config.json state.json');
const c=parseConfig(JSON.parse(readFileSync(configPath,'utf8')) as unknown);
for(const key of ['BACKEND_URL','ADMIN_TOKEN','CUSTOMER_TOKEN','OTHER_CUSTOMER_TOKEN','PUBLISHABLE_KEY']) assert.ok(process.env[key],`Missing ${key}`);
const base=environment('BACKEND_URL').replace(/\/$/,'');
const state: State=existsSync(statePath)?parseState(JSON.parse(readFileSync(statePath,'utf8')) as unknown):{mode,company_id:c.company_id,checks:[]};
assert.equal(state.mode,mode);assert.equal(state.company_id,c.company_id);
const save=()=>writeFileSync(statePath,JSON.stringify(state,null,2)+'\n',{mode:0o600});
const A=`/admin/b2b/companies/${encodeURIComponent(c.company_id)}`;
const S="/store/b2b";
const id=(value: unknown)=>encodeURIComponent(text(value,'identifier'));
function pOf(x: ApiData): Proposition {const p=x.sales_proposal;assert.ok(p?.id&&Number.isInteger(p.revision));return p}
function bind(p: Proposition){state.proposition_id=p.id;state.revision=p.revision;const native=p.draft_order_id??p.draft_order?.id;assert.ok(native);if(state.draft_order_id)assert.equal(native,state.draft_order_id);state.draft_order_id=native;state.last_proposition=p;save();return p}
const ap=()=>`/admin/b2b/sales-proposals/${id(state.proposition_id)}`;
const sp=()=>`${S}/sales-proposals/${id(state.proposition_id)}`;
async function request(actor: Actor,method: Method,path: string,body?: unknown,extra: Record<string, string>={}): Promise<ResponseData>{
 const token=environment(actor==='admin'?'ADMIN_TOKEN':actor==='other'?'OTHER_CUSTOMER_TOKEN':'CUSTOMER_TOKEN');
 const r=await fetch(base+path,{method,headers:{authorization:`Bearer ${token}`,'x-publishable-api-key':environment('PUBLISHABLE_KEY'),'content-type':'application/json',...(path.startsWith(S+'/') && !path.includes('/invitations/') ? {'x-manta-company-id':c.company_id}:{}),...extra},...(body===undefined?{}:{body:JSON.stringify(body)})});
 const raw: unknown=await r.json().catch(()=>({}));
 const diagnostic = typeof raw === 'object' && raw !== null && !Array.isArray(raw) ? object(raw, 'response') : {};
 state.checks.push({method,path,status:r.status,...(r.status>=400?{error:{type:typeof diagnostic.type === 'string' ? diagnostic.type : undefined,code:typeof diagnostic.code === 'string' ? diagnostic.code : undefined}}:{})});save();
 const data=parseApiData(raw);return {status:r.status,data,headers:r.headers};
}
async function ok(actor: Actor,method: Method,path: string,body?: unknown,extra?: Record<string, string>){const r=await request(actor,method,path,body,extra);assert.ok(r.status>=200&&r.status<300,`${method} ${path}: ${r.status}`);return r}
async function denied(actor: Actor,method: Method,path: string,body?: unknown,statuses: number[]=[403],extra?: Record<string, string>){const r=await request(actor,method,path,body,extra);assert.ok(statuses.includes(r.status),`Expected refusal ${method} ${path}: ${r.status}`);assert.ok(!r.data.proposition&&!r.data.quote&&!r.data.order,'Refusal leaked a record');return r}
async function adminRead(){return bind(pOf((await ok('admin','GET',ap())).data))}
async function storeRead(){return pOf((await ok('buyer','GET',sp())).data)}
async function nativeWrite(suffix: string,body: unknown={},method: Method='POST',revision=state.revision){
 const r=await ok('admin',method,`/admin/b2b/sales-proposals/${id(state.proposition_id)}/native/draft-orders/${id(state.draft_order_id)}${suffix}`,body,{'x-b2b-proposition-revision':String(revision)});
 assert.ok(typeof r.data.proposition_revision === 'number' && Number.isInteger(r.data.proposition_revision));assert.equal(Number(r.headers.get('x-b2b-proposition-revision')),r.data.proposition_revision);state.revision=r.data.proposition_revision;save();return r.data;
}
async function editAndPublish(){
 const before=await adminRead();assert.ok(['requested','changes_requested'].includes(before.status));const stale=before.revision;
 const previousPublic=before.status==='changes_requested'?await storeRead():null;
 const native=(await ok('admin','GET',`/admin/b2b/sales-proposals/${id(before.id)}/native/orders/${id(state.draft_order_id)}?fields=id,items.*`)).data.order;
 const nativeItems=itemsOf(native); const item=nativeItems.find(x=>x.variant_id===c.variant_id)??nativeItems[0];assert.ok(item?.id);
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
 const savedItem=itemsOf(privateP.draft_order).find(x=>x.id===item.id);assert.ok(savedItem);assert.equal(Number(savedItem.quantity),nextQuantity);assert.equal(Number(savedItem.unit_price),nextPrice);
 const stalePublish=await denied('admin','POST',ap()+'/publish',{revision:stale},[400]);assert.equal(stalePublish.data.type,'invalid_data');
 const staleAccept=await denied('buyer','POST',sp()+'/confirm',{revision:stale},[400]);assert.equal(staleAccept.data.type,'invalid_data');
 await denied('admin','POST',`/admin/b2b/sales-proposals/${id(state.proposition_id)}/native/draft-orders/${id(state.draft_order_id)}/edit`,{},[409],{'x-b2b-proposition-revision':String(stale)});
 if(previousPublic){const privateStore=await storeRead();assert.deepEqual(privateStore.draft_order,previousPublic.draft_order);assert.notDeepEqual(itemsOf(privateP.draft_order),itemsOf(previousPublic.draft_order),'Private edit must contain a real terms change');state.private_terms_hidden=true;save();}
 bind(pOf((await ok('admin','POST',ap()+'/publish',{revision:privateP.revision})).data));assert.equal(required(state.last_proposition,'last_proposition').status,'published');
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
   const preview=(await ok('buyer','GET',`${S}/sales-proposals/transfer-preview?cart_id=${id(state.cart_id)}`)).data;
   assert.equal(preview.eligible,true,JSON.stringify(preview.blockers));assert.ok(preview.fingerprint);
   state.fingerprint=preview.fingerprint;state.idempotency_key=randomUUID();
   state.transfer_body={cart_id:required(state.cart_id,'cart_id'),intent:'quote',expected_fingerprint:preview.fingerprint,message:'Please quote these quantities.'};save();
  }
  let r=await ok('buyer','POST',S+'/sales-proposals',state.transfer_body,{'Idempotency-Key':required(state.idempotency_key,'idempotency_key')});
  state.transfer_id=r.data.transfer?.id;assert.ok(state.transfer_id);save();
  if(r.status===202){state.transfer_pending=true;save();console.log('Transfer processing: rerun init with this same state/body/key after Retry-After = '+r.headers.get('retry-after'));process.exit(0)}
  assert.ok([200,201].includes(r.status));assert.equal(required(r.data.transfer,'transfer').status,'completed');assert.ok(required(r.data.transfer,'transfer').proposition_id);state.proposition_id=required(r.data.transfer,'transfer').proposition_id;state.transfer_pending=false;state.cart_pointer=r.data.cart_pointer;save();
  const replay=await ok('buyer','POST',S+'/sales-proposals',state.transfer_body,{'Idempotency-Key':required(state.idempotency_key,'idempotency_key')});assert.equal(replay.status,200);assert.equal(required(replay.data.transfer,'transfer').id,state.transfer_id);assert.equal(required(replay.data.transfer,'transfer').proposition_id,state.proposition_id);
  const mismatch=await denied('buyer','POST',S+'/sales-proposals',{...state.transfer_body,message:'Changed body'},[422],{'Idempotency-Key':required(state.idempotency_key,'idempotency_key')});
  assert.equal(mismatch.data.type,'duplicate_error');assert.equal(mismatch.data.code,'invalid_request_error');
  state.idempotency_mismatch_refused={status:mismatch.status,type:mismatch.data.type,code:mismatch.data.code};save();
  const p=await adminRead();assert.equal(p.origin,'customer');
  const cart=(await ok('buyer','GET',`${S}/carts/${id(state.cart_id)}`)).data.cart;assert.equal(required(cart,'cart').b2b_purchase_state,'transferred');
  await denied('buyer','POST',`${S}/carts/${id(state.cart_id)}`,{email:c.transaction_email},[409]);
  // Initial RFQ preparation, native save and publication.
  await editAndPublish();
 }else{
  const path=`/admin/b2b/sales-proposals?draft_order_id=${id(state.draft_order_id)}`;
  const observed=(await ok('admin','GET',path)).data;assert.ok(typeof observed.draft_version === 'number' && Number.isInteger(observed.draft_version));
  state.draft_version=observed.draft_version;state.share_body={draft_version:observed.draft_version,...(observed.sales_proposal?{revision:observed.sales_proposal.revision}:{})};save();
  // A deliberately different version is a negative test, never a successful version source.
  await denied('admin','POST','/admin/b2b/sales-proposals',{draft_order_id:state.draft_order_id,...state.share_body,draft_version:observed.draft_version+1},[409]);
  bind(pOf((await ok('admin','POST','/admin/b2b/sales-proposals',{draft_order_id:state.draft_order_id,...state.share_body})).data));assert.equal(required(state.last_proposition,'last_proposition').origin,'merchant');assert.equal(required(state.last_proposition,'last_proposition').status,'published');
 }
 state.initialized=true;save();
}else if(command==='negotiate'){
 assert.ok(state.initialized);const p=await storeRead();assert.equal(p.status,'published');
 const beforePending=await adminRead();
 await nativeWrite('/edit');
 await denied('buyer','POST',sp()+'/confirm',{revision:p.revision},[409]);
 const sharePath=`/admin/b2b/sales-proposals?draft_order_id=${id(state.draft_order_id)}`;
 const observedShare=(await ok('admin','GET',sharePath)).data;assert.ok(typeof observedShare.draft_version === 'number' && Number.isInteger(observedShare.draft_version));assert.equal(required(observedShare.sales_proposal,'proposition').revision,p.revision);
 await denied('admin','POST','/admin/b2b/sales-proposals',{draft_order_id:state.draft_order_id,draft_version:observedShare.draft_version,revision:required(observedShare.sales_proposal,'proposition').revision},[409]);
 await nativeWrite('/edit',{},'DELETE');
 const afterCancel=await adminRead();assert.equal(afterCancel.revision,beforePending.revision);assert.equal(afterCancel.status,beforePending.status);assert.equal(afterCancel.expires_at,beforePending.expires_at);
 const acceptableAgain=await storeRead();assert.equal(acceptableAgain.status,'published');assert.equal(acceptableAgain.revision,p.revision);assert.deepEqual(acceptableAgain.draft_order,p.draft_order);state.unchanged_public_snapshot_after_cancel=true;save();
 await ok('buyer','POST',sp()+'/messages',{revision:p.revision,text:'Can we revise the quantity and unit price?'});
 bind(pOf((await ok('buyer','POST',sp()+'/request-change',{revision:p.revision,message:'Please send revised terms.'})).data));
 assert.equal(required(state.last_proposition,'last_proposition').status,'changes_requested');await editAndPublish();state.negotiated=true;save();
}else if(command==='confirm'){
 assert.ok(state.negotiated);const p=await storeRead();assert.ok(['published','confirmed'].includes(p.status));
 const before=await adminRead();
 await denied('other','GET',sp());await denied('other','POST',sp()+'/confirm',{revision:p.revision});
 const after=await adminRead();assert.equal(after.status,before.status);assert.equal(after.revision,before.revision);assert.equal(after.order_id??null,before.order_id??null);
 // The sent revision remains the commercial reference. The buyer selects
 // delivery on the current draft and accepts the resulting total separately.
 if (!state.confirm_body && p.status === "published" && !p.acceptance) {
  const revision=p.revision;
  let draft_version:number|undefined;
  if (p.delivery_deferred === true) {
   const delivery=sp()+"/checkout-delivery";
   const initial=(await ok('buyer','GET',delivery)).data;
   assert.equal(initial.revision,revision);
   const atAddress=(await ok('buyer','POST',delivery,{
    revision,draft_version:required(initial.draft_version,"initial draft version"),
    shipping_address_id:c.shipping_address_id,shipping_phone:c.shipping_phone,
   })).data;
   const ready=(await ok('buyer','POST',delivery,{
    revision,draft_version:required(atAddress.draft_version,"address draft version"),
    shipping_option_id:c.shipping_option_id,
   })).data;
   assert.equal(ready.ready,true);
   assert.equal(ready.selected_shipping_option_id,c.shipping_option_id);
   assert.ok(ready.checkout_total!=null && Number.isFinite(Number(ready.checkout_total)));
   assert.equal(Number(ready.checkout_total),Number(ready.order?.total));
   assert.deepEqual((await storeRead()).draft_order,p.draft_order);
   draft_version=required(ready.draft_version,"reviewed draft version");
  }
  const decision=(await ok('buyer','POST',sp()+'/accept',{revision,draft_version})).data;
  assert.equal(object(decision.acceptance,'acceptance').revision,revision);
  assert.ok(!decision.order);
 }
 const body=state.confirm_body??{revision:p.revision};state.confirm_body=body;save();
 const accepted=(await ok('buyer','POST',sp()+'/confirm',body)).data;assert.equal(required(accepted.order,'order').id,state.draft_order_id);
 const countAfterAccept=(await ok('admin','GET','/admin/b2b/orders?limit=1')).data.count;
 const replay=(await ok('buyer','POST',sp()+'/confirm',body)).data;assert.equal(required(replay.order,'order').id,state.draft_order_id);
 const countAfterReplay=(await ok('admin','GET','/admin/b2b/orders?limit=1')).data.count;assert.equal(countAfterReplay,countAfterAccept);state.replay_order_count_unchanged=true;
 const persisted=await adminRead();assert.equal(persisted.status,'confirmed');assert.equal(persisted.order_id,state.draft_order_id);
 const native=(await ok('admin','GET',`/admin/b2b/orders/${id(state.draft_order_id)}?fields=id,is_draft_order`)).data.order;assert.ok(native);assert.equal(native.id,state.draft_order_id);assert.equal(native.is_draft_order,false);
 state.same_native_order_verified=true;state.confirmed=true;save();
}else if(command==='revocation'){
 assert.ok(state.confirmed);assert.ok(!state.membership_restore_required,'Previous membership restoration is pending; accept a renewed invitation and verify Company access before clearing the compensation flag');const me=(await ok('buyer','GET','/store/customers/me')).data.customer;assert.ok(me);assert.equal(me.id,c.customer_id);
 const before=await adminRead();const path=`${A}/buyers/${id(me.id)}`;delete state.membership_restore_invitation_id;state.membership_restore_required=true;save();
 let revocationFailed=false,restorationFailed=false;
 try{
  await ok('admin','DELETE',path);await denied('buyer','GET',sp());
  await denied('buyer','POST',sp()+'/confirm',state.confirm_body);
  const after=await adminRead();assert.equal(after.revision,before.revision);assert.equal(after.order_id,before.order_id);assert.equal(after.status,before.status);
  state.revoked_session_refused=true;save();
 }catch{revocationFailed=true;}
 try{
  // Admin addition issues a pending invitation; it is never an active grant.
  const issued=(await ok('admin','POST',A+'/buyers',{customer_id:me.id})).data;
  assert.equal(issued.mode,'invited');
  const invitation=object(issued.invitation,'Restoration invitation');
  assert.equal(invitation.status,'pending');
  state.membership_restore_invitation_id=text(invitation.id,'Restoration invitation ID');save();
  let link: URL;
  try { link=new URL(text(issued.invitation_url,'Restoration invitation URL')); }
  catch { throw new Error('Restoration invitation URL unavailable'); }
  assert.ok(['http:','https:'].includes(link.protocol)&&!link.username&&!link.password,'Invalid restoration invitation URL');
  const restorationToken=link.searchParams.get('token');
  assert.ok(typeof restorationToken==='string'&&/^[A-Za-z0-9_-]{43}$/.test(restorationToken),'Restoration token unavailable');
  await ok('buyer','POST','/store/b2b/invitations/accept',{token:restorationToken});
  const restored=object((await ok('buyer','GET',S+'/company')).data.company,'Restored Company access');
  assert.equal(text(restored.id,'Restored Company ID'),c.company_id);
  state.membership_restore_required=false;save();
 }catch{restorationFailed=true;}
 // Keep both phase failures visible without exposing response bodies or private links.
 const failures: Error[]=[];
 if(revocationFailed)failures.push(new Error('Revocation checks failed'));
 if(restorationFailed)failures.push(new Error('Membership restoration failed'));
 if(failures.length)throw new AggregateError(failures,'Revocation workflow failed');
}else throw new Error('COMMAND: prepare | init | negotiate | confirm | revocation');
console.log(JSON.stringify({mode,command,state:statePath,proposition_id:state.proposition_id,draft_order_id:state.draft_order_id,revision:state.revision,checks:state.checks.length}));

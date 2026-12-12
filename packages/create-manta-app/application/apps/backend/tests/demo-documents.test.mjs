import test from "node:test"
import assert from "node:assert/strict"
import fs from "node:fs"
import { createRequire } from "node:module"
import { EventEmitter } from "node:events"
import ts from "typescript"
const require = createRequire(import.meta.url)
const root = new URL("../src/", import.meta.url)
class MedusaError extends Error { static Types={FORBIDDEN:"forbidden",UNAUTHORIZED:"unauthorized",INVALID_DATA:"invalid_data",NOT_FOUND:"not_found",CONFLICT:"conflict"}; constructor(type,message){super(message);this.type=type} }
const Modules={FILE:"file",ORDER:"order",REGION:"region"}
let catalogueChecks=0, submissions=[], nativeCalls=0
const mocks={
  "@medusajs/framework/utils":{MedusaError,Modules,ContainerRegistrationKeys:{QUERY:"query"}},
  "@mantajs/core/lib/context":{requireCompany:async(scope,id,actor)=>{if(!actor||!scope.active||id!=="company_a")throw new Error("Company access denied");return{id,currency_code:"eur"}}},
  "@mantajs/core/lib/company-catalog":{
    authorizeCompanyCatalog:async(req,res,next)=>{catalogueChecks++;if(!req.scope.active||!req.auth_context?.actor_id||req.params.company_id!=="company_a")throw new Error("Company access denied");if(req.query.region_id!=="reg_eur"||req.query.sales_channel_id!=="sc_a"||!req.publishable_key_context?.sales_channel_ids?.includes("sc_a"))throw new Error("Catalog context denied");next()},
    requireCompanyCatalogContext:()=>({companyId:"company_a",currencyCode:"eur",salesChannelId:"sc_a"}),
    listCompanyProducts:async(req,res)=>{nativeCalls++;const skip=req.queryConfig?.pagination?.skip??0;res.json({products:req.scope.products.slice(skip,skip+1),count:req.scope.products.length,offset:skip,limit:1})},
  },
  "@mantajs/documents":{
    defineDocumentTemplate:d=>({...d,version:d.version??"1"}),
    documentJobRequest:(template,options)=>({...options,provider_id:"documents-templates",format:template.format,input:{templateRef:template.id,templateVersion:template.version,data:options.data}}),
    documentRequester:async req=>({type:"user",id:req.auth_context.actor_id,name:null}),
    submitDocumentJob:async(scope,raw)=>{
      const request=raw.template?mocks["@mantajs/documents"].documentJobRequest(raw.template,raw):raw
      const prior=scope.jobs.find(j=>j.owner_scope===request.owner_scope&&j.idempotency_key===request.idempotency_key)
      if(prior){if(JSON.stringify(prior.input)!==JSON.stringify(request.input))throw new MedusaError("conflict","Idempotency key reused");return prior}
      submissions.push(request);const job={...request,id:`doc_${scope.jobs.length}`,status:"queued",file_id:null};scope.jobs.push(job);return job
    },
  },
}
function load(relative,cache=new Map()) {
 const url=new URL(relative,root),path=url.pathname;if(cache.has(path))return cache.get(path).exports
 const module={exports:{}};cache.set(path,module)
 const code=ts.transpileModule(fs.readFileSync(url,"utf8"),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX}}).outputText
 new Function("require","exports","module",code)(id=>mocks[id]??(id.startsWith(".")?load(new URL(id.endsWith(".ts")?id:id+".ts",url).pathname.slice(root.pathname.length),cache):require(id)),module.exports,module)
 return module.exports
}
const api=load("lib/demo-documents.ts")
function fixture(){
 const scope={active:true,jobs:[],products:[{id:"prod_a",title:"Runner",variants:[{id:"variant_a",sku:"RUN-A",title:"Black",calculated_price:{calculated_amount:39,currency_code:"eur"}}]},{id:"prod_b",title:"Trainer",variants:[{id:"variant_b",sku:"TRAIN-B",title:"White",calculated_price:{calculated_amount:42,currency_code:"eur"}}]}],
 order:{id:"order_a",display_id:1001,shipping_address:{first_name:"Alex",last_name:"Morgan",address_1:"1 Demo Lane",city:"Paris",country_code:"fr"},items:[{id:"item_a",title:"Runner",variant_title:"Black",variant_sku:"RUN-A",quantity:4}],fulfillments:[{id:"ful_a",created_at:"2026-12-12T10:00:00Z",canceled_at:null,items:[{line_item_id:"item_a",quantity:2}]}]},
 resolve(key){if(key==="manta_documents")return{
 listDocumentJobs:async filters=>this.jobs.filter(j=>Object.entries(filters).every(([k,v])=>j[k]===v)),
 listAndCountDocumentJobs:async(filters,config)=>{const all=this.jobs.filter(j=>Object.entries(filters).every(([k,v])=>j[k]===v));return[all.slice(config.skip,config.skip+config.take),all.length]},
 retrieveDocumentJob:async id=>{const job=this.jobs.find(j=>j.id===id);if(!job)throw new Error("Document not found");return job}};
 if(key==="query")return{graph:async()=>({data:[this.order]})};if(key==="file")return{getDownloadStream:async id=>{this.downloaded=id;const stream=new EventEmitter();stream.pipe=res=>{res.piped=true};stream.destroy=()=>{};return stream}};throw new Error(key)}}
 const req={scope,params:{company_id:"company_a",order_id:"order_a",fulfillment_id:"ful_a"},query:{region_id:"reg_eur",sales_channel_id:"sc_a"},body:{format:"pdf",idempotency_key:"request-a"},auth_context:{actor_id:"alice",actor_type:"customer"},publishable_key_context:{sales_channel_ids:["sc_a"]},queryConfig:{fields:["id","title","variants.*","variants.calculated_price.*"],pagination:{skip:0,take:1}},filterableFields:{}}
 const res=new EventEmitter();res.headers={};res.setHeader=(k,v)=>res.headers[k]=v;res.status=code=>(res.statusCode=code,res);res.json=body=>(res.body=body,res);res.destroy=()=>{};return{scope,req,res}
}
function reset(){submissions=[];catalogueChecks=0;nativeCalls=0}
test("line sheet submits private PDF and XLSX with native Company prices across pages",async()=>{for(const format of ["pdf","xlsx"]){reset();const{req,res}=fixture();req.body.format=format;await api.createLineSheet(req,res);assert.equal(res.statusCode,202);assert.equal(submissions.length,1);const job=submissions[0];assert.equal(job.access,"private");assert.equal(job.format,format);assert.ok(catalogueChecks>0);assert.equal(nativeCalls,2);const json=JSON.stringify(job.input);assert.match(json,/RUN-A/);assert.match(json,/TRAIN-B/);assert.match(json,/39/);assert.match(json,/42/);assert.match(json,/eur/);assert.doesNotMatch(JSON.stringify(res.body),/file_id|public_url|owner_scope|templateFingerprint/)}})
test("line sheet rejects inactive Buyer, wrong Company, key, region and channel before submission",async()=>{for(const change of [f=>f.scope.active=false,f=>f.req.params.company_id="company_b",f=>f.req.publishable_key_context.sales_channel_ids=[],f=>f.req.query.region_id="reg_usd",f=>f.req.query.sales_channel_id="sc_b"]){reset();const f=fixture();change(f);await assert.rejects(()=>api.createLineSheet(f.req,f.res),/denied/);assert.equal(submissions.length,0)}})
test("missing calculated price fails closed instead of inventing a price",async()=>{reset();const{scope,req,res}=fixture();delete scope.products[0].variants[0].calculated_price;await assert.rejects(()=>api.createLineSheet(req,res),/price/i);assert.equal(submissions.length,0)})
test("Company document metadata is scoped, paginated and rechecks active membership",async()=>{const{scope,req,res}=fixture();scope.jobs.push({id:"mine",owner_scope:"demo:company:company_a",source_ref:"company:company_a",metadata:{company_id:"company_a"},status:"queued",input:{secret:true},file_id:"private-key"},{id:"other",owner_scope:"demo:company:company_b",source_ref:"company:company_b",metadata:{company_id:"company_b"}});req.query.limit="1";req.query.offset="0";await api.listCompanyDocuments(req,res);assert.equal(res.body.count,1);assert.equal(res.body.documents[0].id,"mine");assert.doesNotMatch(JSON.stringify(res.body),/secret|private-key|owner_scope/);scope.active=false;await assert.rejects(()=>api.listCompanyDocuments(req,res),/denied/)})
test("cross Company direct download denied despite known job id",async()=>{const{scope,req,res}=fixture();scope.jobs.push({id:"foreign",owner_scope:"demo:company:company_b",source_ref:"company:company_b",metadata:{company_id:"company_b"},status:"ready",file_id:"private-key"});req.params.document_id="foreign";await assert.rejects(()=>api.downloadCompanyDocument(req,res));assert.equal(scope.downloaded,undefined)})
test("authorized ready download streams File and never returns a signed URL",async()=>{const{scope,req,res}=fixture();scope.jobs.push({id:"mine",owner_scope:"demo:company:company_a",source_ref:"company:company_a",metadata:{company_id:"company_a"},status:"ready",access:"private",file_id:"private-key",filename:"line-sheet.pdf",mime_type:"application/pdf"});req.params.document_id="mine";await api.downloadCompanyDocument(req,res);assert.equal(scope.downloaded,"private-key");assert.equal(res.piped,true);assert.equal(res.headers["Cache-Control"],"private, no-store");assert.equal(res.body,undefined)})
test("packing slip only uses actual fulfillment quantities, remains stable on replay and never mutates Order",async()=>{reset();const{scope,req,res}=fixture();req.auth_context={actor_id:"admin_a",actor_type:"user"};req.body={};const original=JSON.stringify(scope.order);await api.createPackingSlip(req,res);assert.equal(res.statusCode,202);assert.equal(JSON.stringify(scope.order),original);assert.equal(submissions.length,1);assert.equal(submissions[0].access,"private");const snapshot=JSON.stringify(submissions[0].input);assert.match(snapshot,/RUN-A/);assert.match(snapshot,/"quantity":2/);assert.doesNotMatch(snapshot,/total|payment/);const id=res.body.document.id;scope.order.items[0].title="Changed later";scope.jobs[0].status="ready";scope.jobs[0].file_id="same-file";await api.createPackingSlip(req,res);assert.equal(res.body.document.id,id);assert.equal(submissions.length,1);assert.equal(JSON.stringify(scope.jobs[0].input),snapshot)})
test("simultaneous packing requests admit a single snapshot/job",async()=>{reset();const{scope,req}=fixture();req.auth_context={actor_id:"admin_a",actor_type:"user"};req.body={};const a=fixture().res,b=fixture().res;await Promise.all([api.createPackingSlip(req,a),api.createPackingSlip(req,b)]);assert.equal(scope.jobs.length,1);assert.equal(a.body.document.id,b.body.document.id)})
test("unknown fulfillment and first generation after cancellation are rejected",async()=>{for(const cancelled of [false,true]){reset();const{scope,req,res}=fixture();req.auth_context={actor_id:"admin_a",actor_type:"user"};req.body={};if(cancelled)scope.order.fulfillments[0].canceled_at="2026-12-12T12:00:00Z";else req.params.fulfillment_id="foreign";await assert.rejects(()=>api.createPackingSlip(req,res));assert.equal(submissions.length,0)}})
test("packing replay exposes current source cancellation without regenerating stable file",async()=>{reset();const{scope,req,res}=fixture();req.auth_context={actor_id:"admin_a",actor_type:"user"};req.body={};await api.createPackingSlip(req,res);scope.order.fulfillments[0].canceled_at="2026-12-12T12:00:00Z";await api.createPackingSlip(req,res);assert.equal(submissions.length,1);assert.equal(res.body.source_cancelled,true)})
test("packing merchant boundary rejects a Store actor",async()=>{reset();const{req,res}=fixture();await assert.rejects(()=>api.createPackingSlip(req,res),/authentication|merchant|Admin/i);assert.equal(submissions.length,0)})
test("line sheet never truncates the catalogue at one hundred products",async()=>{reset();const{scope,req,res}=fixture();scope.products=Array.from({length:101},(_,index)=>({id:`prod_${index}`,title:`Product ${index}`,variants:[{id:`variant_${index}`,sku:`SKU-${index}`,title:"One",calculated_price:{calculated_amount:index+1,currency_code:"eur"}}]}));await api.createLineSheet(req,res);assert.equal(submissions[0].input.data.lines.length,101);assert.equal(submissions[0].input.data.lines[100].sku,"SKU-100")})
test("line sheet server owns authorization scope, source and requester",async()=>{for(const injected of [{owner_scope:"demo:company:company_b"},{source_ref:"company:company_b"},{requested_by:{type:"user",id:"bob"}}]){reset();const{req,res}=fixture();Object.assign(req.body,injected);await assert.rejects(()=>api.createLineSheet(req,res));assert.equal(submissions.length,0)}})
test("queued download and post-revocation download never open storage",async()=>{for(const active of [false,true]){const{scope,req,res}=fixture();scope.active=active;scope.jobs.push({id:"mine",owner_scope:"demo:company:company_a",source_ref:"company:company_a",metadata:{company_id:"company_a"},access:"private",status:"queued",file_id:null});req.params.document_id="mine";await assert.rejects(()=>api.downloadCompanyDocument(req,res));assert.equal(scope.downloaded,undefined)}})
test("merchant direct Order download checks association even with a known File-backed job",async()=>{const{scope,req,res}=fixture();req.auth_context={actor_id:"admin_a",actor_type:"user"};scope.jobs.push({id:"foreign",owner_scope:"demo:order:order_b",source_ref:"order:order_b",metadata:{order_id:"order_b"},access:"private",status:"ready",file_id:"private-key"});req.params.document_id="foreign";await assert.rejects(()=>api.downloadOrderDocument(req,res));assert.equal(scope.downloaded,undefined)})

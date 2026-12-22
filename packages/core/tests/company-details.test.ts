import "reflect-metadata";
import { test } from "node:test";
import assert from "node:assert/strict";
import * as route from "../src/api/store/b2b/company/route";
import { myCompanies } from "../src/lib/store";
import { companyAddress, createCompanyAddress } from "../src/lib/store-parity";
import B2BCoreService from "../src/modules/b2b-core/service";
import { companyCapabilities } from "../src/lib/company-roles";

const save = route.POST;
const billing = { address_1: "12 rue Neuve", city: "Tours", postal_code: "37000", country_code: "fr" };
function fixture(role = "admin") {
  const company = { id: "A", name: "Original", status: "active", slug: "original", metadata: { legal_name: "Legal" } };
  const buyer = { company_id: "A", customer_id: "person", active: true, role };
  const rows: any[] = [{ id: "ship", kind: "shipping", company_id: "A", is_default_shipping: true }];
  const events: any[] = [];
  let committed = 0;
  let locked = false;
  const container: any = {
    baseRepository: {
      getFreshManager: () => ({}), serialize: async (value: any) => value,
      transaction: async (write: any) => {
        const result = await write({execute: async (sql: string) => {
          if (sql.includes("b2b_company where")) locked = true;
        }});
        committed++;
        return result;
      },
    },
    event_bus: {emit: async (data: any[]) => events.push(...data)},
    b2bBuyerService: {list: async (filter: any) => {
      assert.ok(locked);
      assert.deepEqual(filter, {company_id:"A",customer_id:"person",active:true});
      return buyer.active ? [buyer] : [];
    }},
    b2bCompanyService: {
      list: async () => [company],
      update: async ([{selector,data}]: any[]) => {
        assert.deepEqual(selector,{id:"A"});
        assert.deepEqual(Object.keys(data),["name"]);
        return [Object.assign(company,data)];
      },
    },
    b2bCompanyAddressService: {
      list: async (filter: any) => rows.filter(row => Object.entries(filter).every(([k,v])=>row[k]===v)),
      create: async ([row]: any[]) => { rows.push({...row,id:"bill"}); return [rows.at(-1)]; },
      update: async ([{selector,data}]: any[]) => [Object.assign(rows.find(r=>r.id===selector.id),data)],
    },
  };
  const service = new B2BCoreService(container, { commerce: { mode: "mixed" } });
  const api = {
    retrieveCompany: async () => company,
    listBuyers: async () => [{...buyer}],
    listCompanyAddresses: container.b2bCompanyAddressService.list,
    updateStoreCompanyDetails: (...args:any[]) => (service as any).updateStoreCompanyDetails(...args),
    saveCompanyStoreAddress: (...args:any[]) => (service as any).saveCompanyStoreAddress(...args),
  };
  const req:any = {method:"POST", headers: { "x-manta-company-id": "A" }, params: { }, auth_context:{actor_type:"customer",actor_id:"person"},
    scope:{resolve:(key:string)=>key==="b2b_core"?api:{retrieveCustomer:async()=>({id:"person"})}}};
  const res:any = {json:(data:any)=>data, status:()=>res};
  return {req,res,api,buyer,rows,company,events,container,commits:()=>committed};
}

test("company.manage belongs to Admin alone, both profiles can read identity", async () => {
  assert.ok(companyCapabilities("admin").includes("company.manage"));
  assert.ok(!companyCapabilities("member").includes("company.manage"));
  const f=fixture("member");
  assert.equal((await route.GET(f.req,f.res) as any).company.name,"Original");
  f.req.body={name:"Other"};
  await assert.rejects(save(f.req,f.res),/Admin/);
  assert.equal(f.commits(),0);
});

test("Admin edits one active company and a singleton billing address without changing its delivery default",async()=>{
  const f=fixture();
  f.req.body={name:"  New  ",billing_address:{...billing,phone:"123"}};
  const created:any=await save(f.req,f.res);
  assert.equal(created.company.name,"New");
  assert.equal(f.company.slug,"original");
  assert.equal(f.company.metadata.legal_name,"Legal");
  assert.equal(created.billing_address.company,"New");
  assert.equal(created.billing_address.kind,"billing");
  assert.equal(f.commits(),1);
  f.req.body={billing_address:{phone:null, city:"Lyon"}};
  const updated:any=await save(f.req,f.res);
  assert.equal(updated.billing_address.phone,null);
  assert.equal(updated.billing_address.address_1,billing.address_1);
  assert.equal(updated.billing_address.city,"Lyon");
  f.req.body={name:"Latest"};
  assert.equal((await save(f.req,f.res) as any).billing_address.id,"bill");
  assert.equal(f.rows.length,2);
  assert.equal(f.rows[0].is_default_shipping,true);
  assert.equal(f.commits(),3);
});

test("invalid inputs, incomplete first billing or lost rights leave identity unchanged",async()=>{
  const f=fixture();
  for(const body of [{},{name:"  "},{name:"X",slug:"x"},{status:"active"},{metadata:{}},{billing_address:{}},
    {billing_address:{...billing,kind:"shipping"}},{billing_address:{country_code:"France"}},{name:"X",billing_address:{city:"Paris"}}]){
    f.req.body=body;
    await assert.rejects(save(f.req,f.res));
  }
  f.req.body={name:"Other"};
  f.req.headers["x-manta-company-id"]="B";
  f.api.retrieveCompany=async()=>({...f.company,id:"B"});
  await assert.rejects(save(f.req,f.res),/access/i);
  f.req.headers["x-manta-company-id"]="A";
  f.api.retrieveCompany=async()=>f.company;
  const snapshot = {...f.buyer};
  f.api.listBuyers=async()=>[snapshot];
  f.buyer.role="member";
  await assert.rejects(save(f.req,f.res),/Admin/);
  f.buyer.active=false;
  await assert.rejects(save(f.req,f.res),/Admin/);
  assert.equal(f.company.name,"Original");
  assert.equal(f.commits(),0);
});

test("Member cannot write billing via either generic address route, but can save shipping",async()=>{
  const f=fixture("member");
  f.rows.push({...billing,kind:"billing",company_id:"A",id:"bill"});
  for(const body of [{...billing,kind:"billing"},{...billing,is_default_billing:true}]){
    f.req.body=body;
    await assert.rejects(createCompanyAddress(f.req,f.res),/Admin/);
  }
  f.req.params.address_id="bill";
  f.req.body={...billing,city:"Other"};
  await assert.rejects(companyAddress(f.req,f.res),/Admin/);
  assert.equal(f.rows[1].city,"Tours");
  f.req.params.address_id="ship";
  await companyAddress(f.req,f.res);
  assert.equal(f.rows[0].city,"Other");
});

test("renaming follows the previous company name only when billing used it and no explicit name was sent",async()=>{
  const f=fixture();
  f.req.body={billing_address:billing};
  await save(f.req,f.res);
  f.req.body={name:"Updated"};
  await save(f.req,f.res);
  assert.equal(f.rows[1].company,"Updated");
  f.req.body={name:"Second",billing_address:{company:"Legal Company"}};
  await save(f.req,f.res);
  assert.equal(f.rows[1].company,"Legal Company");
  f.req.body={name:"Third"};
  await save(f.req,f.res);
  assert.equal(f.rows[1].company,"Legal Company");
});

test("Store company identity excludes internal metadata, related records and application details",async()=>{
  const f=fixture();
  Object.assign(f.company,{currency_code:"eur",buyers:[{private:true}]});
  const read:any=await route.GET(f.req,f.res);
  assert.deepEqual(read.company,{id:"A",name:"Original",currency_code:"eur",status:"active"});
  f.rows.push({...billing,kind:"billing",company_id:"A",id:"bill",metadata:{private:true},owning_company:f.company});
  f.req.body={name:"Renamed"};
  const result:any=await save(f.req,f.res);
  assert.deepEqual(result.company,{id:"A",name:"Renamed",currency_code:"eur",status:"active"});
  assert.equal(result.billing_address.city,"Tours");
  assert.equal(result.billing_address.owning_company,undefined);
  assert.equal(result.billing_address.metadata,undefined);
});

test("the company selector keeps active status, currency and scoped grants without company metadata",async()=>{
  const f=fixture();
  Object.assign(f.buyer,{id:"buyer"});
  Object.assign(f.api,{listAndCountCompanies:async()=>[[{...f.company,currency_code:"eur"}],1]});
  f.req.query={};
  const page:any=await myCompanies(f.req,f.res);
  assert.equal(page.count,1);
  assert.deepEqual(page.companies,[{id:"A",name:"Original",currency_code:"eur",status:"active",
    buyer_id:"buyer",buyer_role:"admin",buyer_capabilities:companyCapabilities("admin")}]);
});

test("shared address edits retain native display fields and expose only a public Company",async()=>{
  const f=fixture("member");
  Object.assign(f.company,{currency_code:"eur"});
  f.req.params.address_id="ship";
  f.req.body={...billing,kind:"shipping",label:"Warehouse"};
  const result:any=await companyAddress(f.req,f.res);
  assert.deepEqual(result.company,{id:"A",name:"Original",currency_code:"eur",status:"active"});
  assert.equal(result.address.id,"ship");
  assert.equal(result.address.kind,"shipping");
  assert.equal(result.address.address_name,"Warehouse");
  assert.equal(result.address.is_default_shipping,true);
  assert.equal(result.address.is_default_billing,false);
  assert.equal(result.address.city,billing.city);
});

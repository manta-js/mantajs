import {resourceFields} from "../lib/resources";
import type {MedusaContainer} from "@medusajs/framework/types";
import {MedusaError,Modules} from "@medusajs/framework/utils";
export type Row=Record<string,any>;
const invalid=()=>{throw new MedusaError(MedusaError.Types.INVALID_DATA,"Invalid directory query");};
export function directoryQuery(query:Record<string,unknown>,policy=false) {
 const text=(key:string)=>{const value=query[key];if(value===undefined)return undefined;if(typeof value!=="string"||!value||value.length>200)invalid();return value as string;};
 const integer=(key:string,fallback:number,max:number)=>{const value=text(key);if(value===undefined)return fallback;if(!/^\d+$/.test(value))return invalid();const n=Number(value);if(!Number.isSafeInteger(n)||n>max||(key==="limit"&&n<1))return invalid();return n;};
 const status=text("status");if(status&&!["pending","approved","rejected","invalidated","consumed"].includes(status))invalid();
 const order=text("order")??"-created_at";if(!(policy?["created_at","-created_at"]:["created_at","-created_at","amount","-amount","status","-status"]).includes(order))invalid();
 const filters:Record<string,string>={};for(const key of policy?["buyer_id","currency_code"]:["company_id","buyer_id","status","resource_type"]){const value=text(key);if(value)filters[key]=value;}
 const resource=filters.resource_type;if(resource&&!["cart","draft_order"].includes(resource))invalid();
 const q=text("q");if(policy&&q)invalid();
 return {filters,page:{limit:integer("limit",20,100),offset:integer("offset",0,100000),order,q}};
}
const fields=["id","company_id","buyer_id","customer_id","cart_id","type","status","amount","currency_code","snapshot","snapshot_hash","period","policy_version","policy_limit","handled_by","handled_at","invalidated_by","invalidated_at","consumed_order_id"];
export function approvalDTO(row:Row):Row {const source=row.data??row;const result:Row={};for(const key of fields)if(source[key]!==undefined)result[key]=source[key];for(const key of ["created_at","updated_at"])if(row[key])result[key]=row[key];return {...result,...resourceFields(source)};}
export function policyDTO(row:Row):Row {return {id:row.id,company_id:row.company_id,buyer_id:row.buyer_id,currency_code:row.currency_code,limit:String(row.exact_limit??row.limit),version:row.version,created_at:row.created_at,updated_at:row.updated_at};}
export async function enrichDirectory(container:MedusaContainer,rows:Row[]):Promise<Row[]> {
 if(!rows.length)return rows;
 const core=container.resolve("b2b_core") as any;
 const companyIds=[...new Set(rows.map(row=>row.company_id))];
 const buyerIds=[...new Set(rows.flatMap(row=>[row.buyer_id,row.handled_by,row.invalidated_by]).filter(Boolean))];
 const [companies,buyers]=await Promise.all([core.listCompanies({id:companyIds},{take:companyIds.length}),core.listBuyers({id:buyerIds},{take:buyerIds.length})]);
 const customerIds=[...new Set(buyers.map((buyer:Row)=>buyer.customer_id).filter(Boolean))];
 const customers=customerIds.length?await (container.resolve(Modules.CUSTOMER) as any).listCustomers({id:customerIds},{take:customerIds.length}):[];
 const companyMap=new Map(companies.map((row:Row)=>[row.id,{id:row.id,name:row.name}]));
 const customerMap=new Map<string,Row>(customers.map((row:Row)=>[row.id,row]));
 const buyerMap=new Map(buyers.map((row:Row)=>{const customer=customerMap.get(row.customer_id);return [row.id,{id:row.id,first_name:customer?.first_name??null,last_name:customer?.last_name??null,role:row.role??"admin",active:row.active}];}));
 return rows.map(row=>({...row,company:companyMap.get(row.company_id)??null,buyer:buyerMap.get(row.buyer_id)??null,handled_by_buyer:buyerMap.get(row.handled_by)??null,invalidated_by_buyer:buyerMap.get(row.invalidated_by)??null}));
}
export async function policyTarget(container:MedusaContainer,company_id:string,buyer_id:string) {
 const buyers=await (container.resolve("b2b_core") as any).listBuyers({id:buyer_id,company_id,active:true},{take:1});
 if(!buyers.length||buyers[0].role!=="employee")throw new MedusaError(MedusaError.Types.FORBIDDEN,"Active Company Employee required");
}

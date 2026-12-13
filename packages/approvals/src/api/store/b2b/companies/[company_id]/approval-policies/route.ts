import {directoryQuery,policyDTO,enrichDirectory,policyTarget} from "../../../../../directory";
import type {AuthenticatedMedusaRequest,MedusaResponse} from "@medusajs/framework/http";
import {MedusaError} from "@medusajs/framework/utils";
import {approvalService,customerActor} from "../../../../../helpers";
export async function GET(req:AuthenticatedMedusaRequest,res:MedusaResponse) {const actor=await customerActor(req);const company_id=actor.company_id;const {filters,page}=directoryQuery(req.query,true);filters.company_id=company_id;if(actor.role==="employee")filters.buyer_id=actor.buyer_id;const result=await approvalService(req.scope).pagePolicies(filters,page);res.json({policies:await enrichDirectory(req.scope,result.rows.map(policyDTO)),count:result.count,limit:page.limit,offset:page.offset});}
export async function POST(req:AuthenticatedMedusaRequest<{buyer_id:string;currency_code:string;limit:string}>,res:MedusaResponse) {
 const actor=await customerActor(req);
 if(actor.role!=="admin")throw new MedusaError(MedusaError.Types.FORBIDDEN,"Company Admin required");
 const {buyer_id,currency_code,limit}=req.body??{};
 if(typeof buyer_id!=="string" || typeof currency_code!=="string" || typeof limit!=="string")throw new MedusaError(MedusaError.Types.INVALID_DATA,"Buyer, currency and exact limit required");
 await policyTarget(req.scope,actor.company_id,buyer_id);
 await approvalService(req.scope).setMonthlyLimit({company_id:actor.company_id,buyer_id,currency_code,limit});res.json({buyer_id,currency_code,limit});
}

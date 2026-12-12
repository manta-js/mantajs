import type {AuthenticatedMedusaRequest,MedusaResponse} from "@medusajs/framework/http";
import {MedusaError} from "@medusajs/framework/utils";
import {approvalService,customerActor} from "../../../../../helpers";
export async function GET(req:AuthenticatedMedusaRequest,res:MedusaResponse) {
 const actor=await customerActor(req);
 const filter={company_id:actor.company_id,...(actor.role==="employee"?{buyer_id:actor.buyer_id}:{})};
 res.json({policies:await approvalService(req.scope).listApprovalPolicies(filter,{take:100})});
}
export async function POST(req:AuthenticatedMedusaRequest<{buyer_id:string;currency_code:string;limit:string}>,res:MedusaResponse) {
 const actor=await customerActor(req);
 if(actor.role!=="admin")throw new MedusaError(MedusaError.Types.FORBIDDEN,"Company Admin required");
 const {buyer_id,currency_code,limit}=req.body??{};
 if(typeof buyer_id!=="string" || typeof currency_code!=="string" || typeof limit!=="string")throw new MedusaError(MedusaError.Types.INVALID_DATA,"Buyer, currency and exact limit required");
 const core=req.scope.resolve("b2b_core") as {listBuyers:(filter:Record<string,unknown>,config?:Record<string,unknown>)=>Promise<unknown[]>};
 if(!(await core.listBuyers({id:buyer_id,company_id:actor.company_id,active:true},{take:1})).length)throw new MedusaError(MedusaError.Types.FORBIDDEN,"Active Company membership required");
 await approvalService(req.scope).setMonthlyLimit({company_id:actor.company_id,buyer_id,currency_code,limit});res.json({buyer_id,currency_code,limit});
}

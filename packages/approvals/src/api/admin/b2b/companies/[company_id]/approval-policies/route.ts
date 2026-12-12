import type {AuthenticatedMedusaRequest,MedusaResponse} from "@medusajs/framework/http";
import {MedusaError} from "@medusajs/framework/utils";
import {assertGlobalAdminContext} from "@mantajs/core/lib/authorize-admin";
import {approvalService} from "../../../../../helpers";
export async function GET(req:AuthenticatedMedusaRequest,res:MedusaResponse) {assertGlobalAdminContext(req);res.json({policies:await approvalService(req.scope).listApprovalPolicies({company_id:req.params.company_id},{take:100})});}
export async function POST(req:AuthenticatedMedusaRequest<{buyer_id:string;currency_code:string;limit:string}>,res:MedusaResponse) {
 assertGlobalAdminContext(req);
 const {buyer_id,currency_code,limit}=req.body??{};
 if(typeof buyer_id!=="string" || typeof currency_code!=="string" || typeof limit!=="string")throw new MedusaError(MedusaError.Types.INVALID_DATA,"Buyer, currency and exact limit required");
 const core=req.scope.resolve("b2b_core") as {listBuyers:(filter:Record<string,unknown>,config?:Record<string,unknown>)=>Promise<unknown[]>};
 if(!(await core.listBuyers({id:buyer_id,company_id:req.params.company_id,active:true},{take:1})).length)throw new MedusaError(MedusaError.Types.FORBIDDEN,"Active Company membership required");
 await approvalService(req.scope).setMonthlyLimit({company_id:req.params.company_id,buyer_id,currency_code,limit});res.json({buyer_id,currency_code,limit});
}

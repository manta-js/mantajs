import type {AuthenticatedMedusaRequest,MedusaResponse} from "@medusajs/framework/http";
import {MedusaError} from "@medusajs/framework/utils";
import {approvalService,customerActor,requestCandidate,withApprovalCartLocks} from "../../../../../helpers";
import {createApprovalsWorkflow} from "../../../../../../workflows";
export async function GET(req:AuthenticatedMedusaRequest,res:MedusaResponse) {
 const actor=await customerActor(req);const filter={company_id:actor.company_id,...(actor.role==="employee"?{buyer_id:actor.buyer_id}:{})};
 const approvals=await approvalService(req.scope).listApprovals(filter,{take:100,order:{created_at:"DESC"}});res.json({approvals});
}
export async function POST(req:AuthenticatedMedusaRequest<{cart_id:string}>,res:MedusaResponse) {
 if(typeof req.body?.cart_id!=="string" || !req.body.cart_id)throw new MedusaError(MedusaError.Types.INVALID_DATA,"cart_id required");
 return withApprovalCartLocks(req.scope,req.body.cart_id,async()=>{
  const candidate=await requestCandidate(req,req.body.cart_id);
  const {result}=await createApprovalsWorkflow(req.scope).run({input:candidate});res.status(201).json({approval:result});
 });
}

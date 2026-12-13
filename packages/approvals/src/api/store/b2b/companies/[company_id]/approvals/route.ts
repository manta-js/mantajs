import {directoryQuery,approvalDTO,enrichDirectory} from "../../../../../directory";
import type {AuthenticatedMedusaRequest,MedusaResponse} from "@medusajs/framework/http";
import {MedusaError} from "@medusajs/framework/utils";
import {approvalService,customerActor,requestCandidate,withApprovalCartLocks} from "../../../../../helpers";
import {createApprovalsWorkflow} from "../../../../../../workflows";
export async function GET(req:AuthenticatedMedusaRequest,res:MedusaResponse) {
 const actor=await customerActor(req),{filters,page}=directoryQuery(req.query);
 delete filters.company_id;filters.company_id=actor.company_id;
 if(actor.role==="employee")filters.buyer_id=actor.buyer_id;
 const result=await approvalService(req.scope).pageApprovals(filters,page);
 res.json({approvals:await enrichDirectory(req.scope,result.rows.map(approvalDTO)),count:result.count,limit:page.limit,offset:page.offset});
}
export async function POST(req:AuthenticatedMedusaRequest<{cart_id:string}>,res:MedusaResponse) {
 if(typeof req.body?.cart_id!=="string" || !req.body.cart_id)throw new MedusaError(MedusaError.Types.INVALID_DATA,"cart_id required");
 return withApprovalCartLocks(req.scope,req.body.cart_id,async()=>{
  const candidate=await requestCandidate(req,req.body.cart_id);
  const {result}=await createApprovalsWorkflow(req.scope).run({input:candidate});res.status(201).json({approval:result});
 });
}

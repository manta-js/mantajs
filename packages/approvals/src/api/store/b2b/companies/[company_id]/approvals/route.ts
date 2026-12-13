import {directoryQuery,approvalDTO,enrichDirectory} from "../../../../../directory";
import type {AuthenticatedMedusaRequest,MedusaResponse} from "@medusajs/framework/http";
import {MedusaError} from "@medusajs/framework/utils";
import {approvalService,customerActor,requestCandidate,approvalResource,draftInput,requestDraftCandidate,withApprovalResourceLocks} from "../../../../../helpers";
import {createApprovalsWorkflow} from "../../../../../../workflows";
export async function GET(req:AuthenticatedMedusaRequest,res:MedusaResponse) {
 const actor=await customerActor(req),{filters,page}=directoryQuery(req.query);
 delete filters.company_id;filters.company_id=actor.company_id;
 if(actor.role==="employee")filters.buyer_id=actor.buyer_id;
 const result=await approvalService(req.scope).pageApprovals(filters,page);
 res.json({approvals:await enrichDirectory(req.scope,result.rows.map(approvalDTO)),count:result.count,limit:page.limit,offset:page.offset});
}
export async function POST(req:AuthenticatedMedusaRequest<{cart_id?:string;resource_reference?:{type:"cart"|"draft_order";id:string};expected_revision?:number}>,res:MedusaResponse) {
 const reference=approvalResource(req.body);
 const expected=req.body?.expected_revision;
 if(expected!==undefined&&(!Number.isSafeInteger(expected)||expected<1))throw new MedusaError(MedusaError.Types.INVALID_DATA,"Expected revision must be a positive integer");
 const initial=reference.type==="draft_order"?await draftInput(req,reference.id):undefined;
 return withApprovalResourceLocks(req.scope,reference,initial?.proposition_id,async()=>{
  const candidate=reference.type==="cart"?await requestCandidate(req,reference.id):await requestDraftCandidate(req,reference.id);
  if(initial&&candidate.proposition_id!==initial.proposition_id)throw new MedusaError(MedusaError.Types.NOT_ALLOWED,"Draft negotiation changed");
  if(expected!==undefined&&candidate.resource_revision!==expected)throw new MedusaError(MedusaError.Types.INVALID_DATA,"Accepted Draft revision changed");
  const {result}=await createApprovalsWorkflow(req.scope).run({input:candidate});res.status(201).json({approval:result});
 });
}

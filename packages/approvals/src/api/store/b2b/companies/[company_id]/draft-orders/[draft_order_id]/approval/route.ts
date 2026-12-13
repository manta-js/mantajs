import type {AuthenticatedMedusaRequest,MedusaResponse} from "@medusajs/framework/http";
import {MedusaError} from "@medusajs/framework/utils";
import {customerActor,approvalService,draftInput,withApprovalResourceLocks} from "../../../../../../../helpers";
import {approvalDTO} from "../../../../../../../directory";
import {checkedDraftPlacement} from "../../../../../../../../lib/draft-placement";
/** Pure advisory read under the same proposition lease as confirmation. */
export async function GET(req:AuthenticatedMedusaRequest,res:MedusaResponse){
 const actor=await customerActor(req),id=req.params.draft_order_id;
 if(typeof id!=="string"||!id)throw new MedusaError(MedusaError.Types.INVALID_DATA,"Draft required");
 const initial=await draftInput(req,id);
 return withApprovalResourceLocks(req.scope,{type:"draft_order",id},initial.proposition_id,async()=>{
  const input=await draftInput(req,id);
  if(input.proposition_id!==initial.proposition_id)throw new MedusaError(MedusaError.Types.NOT_ALLOWED,"Draft negotiation changed");
  const candidate=await checkedDraftPlacement(input,{container:req.scope});
  const service=approvalService(req.scope),budget=await service.monthlyAutonomy({company_id:actor.company_id,buyer_id:actor.buyer_id,currency_code:candidate.currency_code});
  const [record]=await service.listApprovals({company_id:actor.company_id,resource_type:"draft_order",resource_id:id,status:["pending","approved"],consumed_order_id:null},{take:1});
  const anotherRequester=!!record&&record.buyer_id!==actor.buyer_id;
  const native=await import("@mantajs/core/negotiation") as unknown as {readDraftPlacementAuthorization?:(scope:typeof req.scope,input:{company_id:string;customer_id:string;draft_order_id:string})=>Promise<{state:string;resume_available:boolean}>};
  if(typeof native.readDraftPlacementAuthorization!=="function")throw new MedusaError(MedusaError.Types.NOT_ALLOWED,"Qualified native Draft authorization unavailable");
  const payment=await native.readDraftPlacementAuthorization(req.scope,{company_id:actor.company_id,customer_id:actor.customer_id,draft_order_id:id});
  const placementAllowed=actor.role==="admin"?!record:anotherRequester?false:await service.canPlace(candidate);
  const can_place=placementAllowed&&(payment.state==="none"||payment.resume_available);
  const request=record?(actor.role==="admin"||!anotherRequester?approvalDTO(record):{id:record.id,status:record.status,buyer_id:record.buyer_id}):null;
  res.json({role:actor.role,buyer_id:actor.buyer_id,can_place,approval_required:actor.role==="employee"&&!can_place,resource_reference:candidate.resource_reference,resource_revision:candidate.resource_revision,proposition_id:candidate.proposition_id,acceptance_id:candidate.acceptance_id,cart_id:null,currency_code:candidate.currency_code,amount:candidate.amount,period:budget.period,limit:actor.role==="admin"?null:budget.limit,committed:budget.committed,reserved:budget.reserved,remaining:actor.role==="admin"?null:budget.remaining,request,...(payment.state!=="none"&&!payment.resume_available?{blocked_reason:"payment_reconciliation"}:{}),...(actor.role==="employee"&&anotherRequester?{blocked_reason:"another_requester"}:{})});
 });
}

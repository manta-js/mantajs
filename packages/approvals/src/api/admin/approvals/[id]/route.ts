import type {AuthenticatedMedusaRequest,MedusaResponse} from "@medusajs/framework/http";
import {MedusaError} from "@medusajs/framework/utils";
import {assertGlobalAdminContext} from "@mantajs/core/lib/authorize-admin";
import {approvalService} from "../../../helpers";
import {approvalDTO,enrichDirectory} from "../../../directory";
export async function GET(req:AuthenticatedMedusaRequest,res:MedusaResponse) {
 assertGlobalAdminContext(req);const service=approvalService(req.scope);
 const row=await service.retrieveApproval(req.params.id);if(!row)throw new MedusaError(MedusaError.Types.NOT_FOUND,"Approval missing");
 const [approval]=await enrichDirectory(req.scope,[approvalDTO(row)]);
 const activity=[{event:"approval.requested",at:approval.created_at,actor:approval.buyer}];
 if(approval.handled_at)activity.push({event:`approval.${approval.status==="rejected"?"rejected":"approved"}`,at:approval.handled_at,actor:approval.handled_by_buyer});
 if(approval.invalidated_at)activity.push({event:"approval.invalidated",at:approval.invalidated_at,actor:approval.invalidated_by_buyer});
 const notifications=(await service.listApprovalOutboxes({approval_id:approval.id},{take:100,order:{created_at:"ASC"}})).map((row:any)=>({resource_reference:row.resource_reference??approval.resource_reference,resource_revision:row.resource_revision??approval.resource_revision,event:row.event,status:row.status,attempts:row.attempts??0,total_attempts:row.total_attempts??0,last_error:row.last_error??null,next_attempt_at:row.next_attempt_at??null,updated_at:row.updated_at}));
 res.json({approval,activity,notifications});
}

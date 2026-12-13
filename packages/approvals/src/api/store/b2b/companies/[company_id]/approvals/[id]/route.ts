import {resourceReference} from "../../../../../../../lib/resources";
import {wakeApprovalNotifications} from "../../../../../../../lib/notifications";
import {approvalDTO,enrichDirectory} from "../../../../../../directory";
import type {AuthenticatedMedusaRequest,MedusaResponse} from "@medusajs/framework/http";
import {MedusaError} from "@medusajs/framework/utils";
import {approvalService,customerActor,withApprovalResourceLocks} from "../../../../../../helpers";
import {updateApprovalsWorkflow} from "../../../../../../../workflows";
export async function POST(req:AuthenticatedMedusaRequest<{status:"approved"|"rejected"|"invalidated"}>,res:MedusaResponse) {
 const actor=await customerActor(req);
 if(!["approved","rejected","invalidated"].includes(req.body?.status))throw new MedusaError(MedusaError.Types.INVALID_DATA,"Approval decision required");
 const service=approvalService(req.scope);
 const [record]=await service.listApprovals({id:req.params.id,company_id:actor.company_id},{take:1});
 if(!record)throw new MedusaError(MedusaError.Types.NOT_FOUND,"Approval missing");
 if(req.body.status==="invalidated"){await withApprovalResourceLocks(req.scope,resourceReference(record.data as any),(record.data as any).proposition_id,async()=>{res.json({approval:await service.invalidateApproval({id:record.id,actor})});});await wakeApprovalNotifications(req.scope);return;}
 const {result}=await updateApprovalsWorkflow(req.scope).run({input:{id:record.id,actor,status:req.body.status}});res.json({approval:result});
}

export async function GET(req:AuthenticatedMedusaRequest,res:MedusaResponse) {
 const actor=await customerActor(req),service=approvalService(req.scope);
 const [row]=await service.listApprovals({id:req.params.id,company_id:actor.company_id,...(actor.role==="employee"?{buyer_id:actor.buyer_id}:{})},{take:1});
 if(!row)throw new MedusaError(MedusaError.Types.NOT_FOUND,"Approval missing");
 const [approval]=await enrichDirectory(req.scope,[approvalDTO(row)]);res.json({approval});
}

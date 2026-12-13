import type {MedusaRequest,MedusaResponse,MedusaNextFunction} from "@medusajs/framework/http";
import {MedusaError} from "@medusajs/framework/utils";
const internal=new Set(["manta-create-approvals","manta-update-approvals","job-manta-approval-notifications"]);
/** These workflows take server-derived actors/candidates. Only their dedicated
 * authenticated API or trusted backend orchestration may invoke them. */
export function guardApprovalWorkflowMutation(req:MedusaRequest,_res:MedusaResponse,next:MedusaNextFunction){
 const segment=req.originalUrl.split("?")[0].split("/")[3];let id:string;
 try{id=decodeURIComponent(segment??"").toLowerCase();}catch{throw new MedusaError(MedusaError.Types.INVALID_DATA,"Invalid workflow URL encoding");}
 if(internal.has(id))throw new MedusaError(MedusaError.Types.FORBIDDEN,"Use the dedicated Company approval API for this internal workflow");
 next();
}

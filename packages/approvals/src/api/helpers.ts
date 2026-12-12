import type {AuthenticatedMedusaRequest} from "@medusajs/framework/http";
import type {MedusaContainer,ILockingModule} from "@medusajs/framework/types";
import {MedusaError,Modules} from "@medusajs/framework/utils";
import {resolveApprovalActor,approvalService,approvalSnapshotHash,type ApprovalPlacementResolver} from "../extensions";
import {requireCart} from "@mantajs/core/lib/context";
import type {Placement} from "../lib/types";
export {approvalService};
export async function customerActor(req:AuthenticatedMedusaRequest) {
 if(req.auth_context?.actor_type!=="customer" || !req.auth_context.actor_id)throw new MedusaError(MedusaError.Types.UNAUTHORIZED,"Customer authentication required");
 return resolveApprovalActor(req.scope,req.params.company_id,req.auth_context.actor_id);
}
export async function requestCandidate(req:AuthenticatedMedusaRequest,cart_id:string):Promise<Placement> {
 const actor=await customerActor(req);
 if(actor.role==="admin")throw new MedusaError(MedusaError.Types.NOT_ALLOWED,"Company Admin buys without approval");
 await requireCart(req.scope,actor.company_id,cart_id,actor.customer_id);
 if(!req.scope.hasRegistration("approvalPlacementResolver"))throw new MedusaError(MedusaError.Types.NOT_ALLOWED,"Approval native amount/snapshot adapter is not configured");
 const resolve=req.scope.resolve<ApprovalPlacementResolver>("approvalPlacementResolver");
 const input={schema_version:1 as const,operation:"cart.complete" as const,commerce_type:"b2b" as const,company_id:actor.company_id,customer_id:actor.customer_id,actor:{type:"customer" as const,id:actor.customer_id},origin:"store" as const,cart_id,currency_code:null,region_id:null,sales_channel_id:null,email:null,items:[],total:null};
 const candidate=await resolve(input,{container:req.scope});
 if(candidate.cart_id!==cart_id)throw new MedusaError(MedusaError.Types.FORBIDDEN,"Cart scope mismatch");
 return {...candidate,...actor,snapshot_hash:approvalSnapshotHash(candidate.snapshot),idempotency_key:`approval-request:${cart_id}`};
}

/** Same native lock order as Core checkout; capture snapshot before pending becomes visible. */
export async function withApprovalCartLocks<T>(container:MedusaContainer,cart_id:string,work:()=>Promise<T>):Promise<T> {
 const locking=container.resolve<ILockingModule>(Modules.LOCKING);
 return locking.execute(`b2b-checkout:${cart_id}`,()=>locking.execute(cart_id,work,{timeout:30,expire:120}),{timeout:30,expire:120});
}

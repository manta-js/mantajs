import type {AuthenticatedMedusaRequest} from "@medusajs/framework/http";
import type {MedusaContainer,ILockingModule} from "@medusajs/framework/types";
import {MedusaError,Modules} from "@medusajs/framework/utils";
import {resolveApprovalActor,approvalService,approvalSnapshotHash,resolveApprovalPlacement} from "../extensions";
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
 const input={schema_version:1 as const,operation:"cart.complete" as const,commerce_type:"b2b" as const,company_id:actor.company_id,customer_id:actor.customer_id,actor:{type:"customer" as const,id:actor.customer_id},origin:"store" as const,cart_id,currency_code:null,region_id:null,sales_channel_id:null,email:null,items:[],total:null};
 const candidate=await resolveApprovalPlacement(input,{container:req.scope});
 if(candidate.cart_id!==cart_id)throw new MedusaError(MedusaError.Types.FORBIDDEN,"Cart scope mismatch");
 return {...candidate,...actor,snapshot_hash:approvalSnapshotHash(candidate.snapshot),idempotency_key:`approval-request:${cart_id}`};
}

/** Same native lock order as Core checkout; capture snapshot before pending becomes visible. */
export async function withApprovalCartLocks<T>(container:MedusaContainer,cart_id:string,work:()=>Promise<T>):Promise<T> {
 const locking=container.resolve<ILockingModule>(Modules.LOCKING);
 return locking.execute(`b2b-checkout:${cart_id}`,()=>locking.execute(cart_id,work,{timeout:30,expire:120}),{timeout:30,expire:120});
}

export function approvalResource(body:unknown):import("../lib/types").ResourceReference {
 const invalid=()=>{throw new MedusaError(MedusaError.Types.INVALID_DATA,"A single purchase resource is required");};
 if(!body||typeof body!=="object")return invalid();
 const value=body as {cart_id?:unknown;resource_reference?:unknown};
 if(value.resource_reference!==undefined){
  if(value.cart_id!==undefined||!value.resource_reference||typeof value.resource_reference!=="object")return invalid();
  const reference=value.resource_reference as {type?:unknown;id?:unknown};
  if(!["cart","draft_order"].includes(String(reference.type))||typeof reference.id!=="string"||!reference.id)return invalid();
  return {type:reference.type as "cart"|"draft_order",id:reference.id};
 }
 if(typeof value.cart_id!=="string"||!value.cart_id)return invalid();
 return {type:"cart",id:value.cart_id};
}
export async function draftInput(req:AuthenticatedMedusaRequest,draft_order_id:string) {
 const actor=await customerActor(req);
 const {readDraftPurchase}=await import("../lib/draft-placement.js");
 const view=await readDraftPurchase(req.scope,{company_id:actor.company_id,customer_id:actor.customer_id,draft_order_id});
 return {schema_version:1 as const,operation:"draft.complete" as const,resource_reference:{type:"draft_order" as const,id:draft_order_id},cart_id:null,company_id:actor.company_id,customer_id:actor.customer_id,actor:{type:"customer" as const,id:actor.customer_id},proposition_id:view.proposition_id,resource_revision:view.revision,acceptance_id:view.acceptance_id,idempotency_key:`approval-request:draft_order:${draft_order_id}`};
}
export async function requestDraftCandidate(req:AuthenticatedMedusaRequest,draft_order_id:string):Promise<Placement> {
 const input=await draftInput(req,draft_order_id),actor=await customerActor(req);
 if(actor.role==="admin")throw new MedusaError(MedusaError.Types.NOT_ALLOWED,"Company Admin buys without approval");
 const {checkedDraftPlacement}=await import("../lib/draft-placement.js");
 return checkedDraftPlacement(input,{container:req.scope});
}
export async function withApprovalResourceLocks<T>(container:MedusaContainer,reference:import("../lib/types").ResourceReference,proposition_id:string|undefined,work:()=>Promise<T>):Promise<T>{
 if(reference.type==="cart")return withApprovalCartLocks(container,reference.id,work);
 if(!proposition_id)throw new MedusaError(MedusaError.Types.NOT_ALLOWED,"Draft proposition binding required");
 const {withPropositionLease}=await import("@mantajs/core/negotiation");
 return withPropositionLease(container,proposition_id,work);
}

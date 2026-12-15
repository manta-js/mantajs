import {checkedDraftPlacement,assertDraftInput,type DraftPlacementExtension,type DraftApprovalPlacementResolver} from "./lib/draft-placement";
export {nativeDraftApprovalPlacementResolver,resolveDraftApprovalPlacement} from "./lib/draft-placement";
export type {DraftPlacementInput,DraftPlacementExtension,DraftApprovalPlacementResolver} from "./lib/draft-placement";
export type {ResourceReference} from "./lib/types";
import { createHash } from "node:crypto";
import type { MedusaContainer } from "@medusajs/framework/types";
import type { B2BExtension, B2BExtensionContext, B2BPurchaseInput, B2BCompanyActionInput } from "@mantajs/core/extensions";
import { MedusaError } from "@medusajs/framework/utils";
import type ApprovalModuleService from "./modules/approval/service";
import { resolveApprovalPlacement, resolveApprovalPlacementForRevalidation } from "./lib/native-placement";
export { nativeApprovalPlacementResolver, resolveApprovalPlacement } from "./lib/native-placement";
import type { Actor, Placement, Receipt } from "./lib/types";
export type { Actor, Placement, Receipt } from "./lib/types";
export const approvalService=(container:MedusaContainer)=>container.resolve<ApprovalModuleService>("approval");
type Buyer={id:string;customer_id:string;company_id:string;active:boolean;role?:"admin"|"employee"|null};
/** Always resolve the actual active Company membership. Never trust auth identity metadata. */
export async function resolveApprovalActor(container:MedusaContainer,company_id:string,customer_id:string):Promise<Actor> {
 const core=container.resolve("b2b_core") as {retrieveCompany:(id:string)=>Promise<{status:string}>;listBuyers:(filter:Record<string,unknown>,config?:Record<string,unknown>)=>Promise<Buyer[]>};
 const company=await core.retrieveCompany(company_id);
 const [buyer]=await core.listBuyers({company_id,customer_id,active:true},{take:1});
 if(company.status!=="active" || !buyer || buyer.company_id!==company_id || buyer.customer_id!==customer_id || !buyer.active || (buyer.role!=null && !["admin","employee"].includes(buyer.role)))throw new MedusaError(MedusaError.Types.FORBIDDEN,"Active Company membership required");
 return {company_id,buyer_id:buyer.id,customer_id,role:buyer.role??"admin"};
}
function canonical(value:unknown):unknown {
 if(Array.isArray(value))return value.map(canonical);
 if(value && typeof value==="object")return Object.fromEntries(Object.entries(value).sort(([a],[b])=>a.localeCompare(b)).map(([k,v])=>[k,canonical(v)]));
 return value;
}
export function approvalSnapshotHash(snapshot:Readonly<Record<string,unknown>>):string {return createHash("sha256").update(JSON.stringify(canonical(snapshot))).digest("hex");}
export type ApprovalPlacementResolver=(input:B2BPurchaseInput,context:B2BExtensionContext)=>Promise<Omit<Placement,"role"|"buyer_id"|"company_id"|"customer_id"|"snapshot_hash"|"idempotency_key">>;
export type ApprovalsExtension=B2BExtension & DraftPlacementExtension & {authorizeCompanyAction:(input:B2BCompanyActionInput,context:B2BExtensionContext)=>Promise<void>;authorizeEmployeePlacement:(input:B2BPurchaseInput,context:B2BExtensionContext)=>Promise<boolean>};
/** Native Company cart resolver by default; applications can override the server adapter. */
export function createApprovalsExtension(options:{resolvePlacement?:ApprovalPlacementResolver;resolveDraftPlacement?:DraftApprovalPlacementResolver;isEnabled?:(context:B2BExtensionContext)=>boolean|Promise<boolean>} = {}):ApprovalsExtension {
 const enabled=async(context:B2BExtensionContext)=>options.isEnabled?await options.isEnabled(context):true;
 const placement=async(input:B2BPurchaseInput,context:B2BExtensionContext,idempotency_key:string,revalidation=false):Promise<Placement>=>{
  if(!input.company_id || input.actor.type!=="customer" || !input.actor.id || input.operation!=="cart.complete" || !input.cart_id)throw new MedusaError(MedusaError.Types.NOT_ALLOWED,"Qualified Company cart checkout required");
  const actor=await resolveApprovalActor(context.container,input.company_id,input.actor.id);
  const candidate=await (options.resolvePlacement ?? (revalidation?resolveApprovalPlacementForRevalidation:resolveApprovalPlacement))(input,context);
  if(candidate.cart_id!==input.cart_id || candidate.currency_code!==input.currency_code)throw new MedusaError(MedusaError.Types.NOT_ALLOWED,"Approval candidate scope mismatch");
  return {...candidate,...actor,snapshot_hash:approvalSnapshotHash(candidate.snapshot),idempotency_key};
 };
 return {
  id:"mantajs.approvals",placementApproval:true,feature:{key:"approvals",label:"Approvals",isEnabled:enabled},
  authorizeCompanyAction:async(input,context)=>{
   if(await enabled(context) && input.action==="cart.prepare" && input.cart_id)await approvalService(context.container).assertCartMutable(input.cart_id);
  },
  authorizeEmployeePlacement:async(input,context)=>{
   if(!(await enabled(context)))return false;
   try {const candidate=await placement(input,context,`manta-checkout:${input.cart_id}:placement`,true);return approvalService(context.container).canPlace(candidate);}catch{return false;}
  },
  validatePurchase:async(input,context)=>{
   if(input.operation==="cart.items.update" && input.cart_id)await approvalService(context.container).assertCartMutable(input.cart_id);
  },
  prepareCheckout:async(input,context)=>{
   if(input.commerce_type!=="b2b")return;
   if(input.actor.type==="user")return;
   if(input.actor.type!=="customer")throw new MedusaError(MedusaError.Types.NOT_ALLOWED,"Authenticated placement actor required");
   if(!input.company_id || !input.actor.id)throw new MedusaError(MedusaError.Types.NOT_ALLOWED,"Authenticated Company placement required");
   const actor=await resolveApprovalActor(context.container,input.company_id,input.actor.id);
   // Admin rights never depend on a Member monetary/snapshot adapter.
   if(actor.role==="admin") {
    // Taking over a pending Member cart is an explicit, audited invalidation first.
    if(input.cart_id)await approvalService(context.container).assertCartMutable(input.cart_id);
    return;
   }
   const candidate=await placement(input,context,`approvals:${input.idempotency_key}`);
   if(!(await enabled(context)))throw new MedusaError(MedusaError.Types.NOT_ALLOWED,"Member approval provider is disabled");
   return await approvalService(context.container).preparePlacement(candidate)??undefined;
  },
  validateDraftPlacement:async(input,context)=>{
   assertDraftInput(input);
   const actor=await resolveApprovalActor(context.container,input.company_id,input.actor.id);
   if(actor.role==="admin"){await approvalService(context.container).assertResourceMutable(input.resource_reference);return;}
   if(!(await enabled(context)))throw new MedusaError(MedusaError.Types.NOT_ALLOWED,"Member approval provider is disabled");
   const candidate=await checkedDraftPlacement(input,context,options.resolveDraftPlacement);
   if(!await approvalService(context.container).canPlace(candidate))throw new MedusaError(MedusaError.Types.NOT_ALLOWED,"Draft monthly autonomy exceeded or exact approval required");
  },
  prepareDraftPlacement:async(input,context)=>{
   assertDraftInput(input);
   const actor=await resolveApprovalActor(context.container,input.company_id,input.actor.id);
   if(actor.role==="admin"){await approvalService(context.container).assertResourceMutable(input.resource_reference);return;}
   if(!(await enabled(context)))throw new MedusaError(MedusaError.Types.NOT_ALLOWED,"Member approval provider is disabled");
   const candidate=await checkedDraftPlacement(input,context,options.resolveDraftPlacement);
   return await approvalService(context.container).preparePlacement(candidate)??undefined;
  },
  completeDraftPlacement:async({receipt,order_id},context)=>{await approvalService(context.container).completePlacement({receipt:parseReceipt(receipt),order_id});},
  compensateDraftPlacement:async({receipt},context)=>{await approvalService(context.container).compensatePlacement({receipt:parseReceipt(receipt)});},
  completeCheckout:async({receipt,order_id},context)=>{await approvalService(context.container).completePlacement({receipt:parseReceipt(receipt),order_id});},
  compensateCheckout:async({receipt},context)=>{await approvalService(context.container).compensatePlacement({receipt:parseReceipt(receipt)});},
 };
}
function parseReceipt(value:unknown):Receipt {
 if(!value || typeof value!=="object" || !("id" in value) || typeof value.id!=="string" || !("budget_id" in value) || typeof value.budget_id!=="string" || !("generation" in value) || !Number.isInteger(value.generation) || Number(value.generation)<1)throw new MedusaError(MedusaError.Types.INVALID_DATA,"Invalid Approval receipt");
 return {id:value.id,budget_id:value.budget_id,generation:Number(value.generation)};
}

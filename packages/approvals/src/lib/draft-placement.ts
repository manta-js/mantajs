import {MathBN,MedusaError,ContainerRegistrationKeys} from "@medusajs/framework/utils";
import type {B2BExtensionContext,B2BCheckoutCompleteInput,B2BCheckoutCompensateInput,B2BCheckoutReceipt} from "@mantajs/core/extensions";
import type {Placement} from "./types";
import {amount} from "./flow";
import {approvalService,resolveApprovalActor,approvalSnapshotHash} from "../extensions";
/** Dedicated negotiation protocol; it never broadens the Cart purchase union. */
export type DraftPlacementInput={schema_version:1;operation:"draft.complete";resource_reference:{type:"draft_order";id:string};cart_id:null;company_id:string;customer_id:string;actor:{type:"customer";id:string};proposition_id:string;resource_revision:number;acceptance_id:string;idempotency_key:string};
export type DraftPlacementExtension={validateDraftPlacement(input:DraftPlacementInput,context:B2BExtensionContext):Promise<void>;prepareDraftPlacement(input:DraftPlacementInput,context:B2BExtensionContext):Promise<B2BCheckoutReceipt|undefined>;completeDraftPlacement(input:B2BCheckoutCompleteInput,context:B2BExtensionContext):Promise<void>;compensateDraftPlacement(input:B2BCheckoutCompensateInput,context:B2BExtensionContext):Promise<void>};
export type DraftApprovalCandidate=Omit<Placement,"role"|"buyer_id"|"company_id"|"customer_id"|"snapshot_hash"|"idempotency_key">;
export type DraftApprovalPlacementResolver=(input:DraftPlacementInput,context:B2BExtensionContext)=>Promise<DraftApprovalCandidate>;
type NativeDraftView={order:Record<string,any>;proposition_id:string;revision:number;acceptance_id:string};
/** Dynamic import keeps Cart-only applications from loading negotiation workflows. */
export async function readDraftPurchase(container:B2BExtensionContext["container"],input:{company_id:string;customer_id:string;draft_order_id:string}):Promise<NativeDraftView>{
 const native=await import("@mantajs/core/negotiation") as unknown as {readNegotiatedDraftPurchase?:(scope:B2BExtensionContext["container"],input:{company_id:string;customer_id:string;draft_order_id:string})=>Promise<NativeDraftView>};
 if(typeof native.readNegotiatedDraftPurchase!=="function")throw new MedusaError(MedusaError.Types.NOT_ALLOWED,"Qualified native Draft integration unavailable");
 return native.readNegotiatedDraftPurchase(container,input);
}
const money=new Set(["quantity","unit_price","compare_at_unit_price","amount","total","subtotal","tax_total","discount_total","original_total","original_tax_total"]);
const exact=(value:unknown)=>MathBN.convert(value as never).toFixed();
const pick=(record:Record<string,any>|undefined|null,fields:string[])=>record==null?null:Object.fromEntries(fields.filter(key=>record[key]!==undefined).map(key=>[key,money.has(key)&&record[key]!=null?exact(record[`raw_${key}`]??record[key]):record[key]]));
const tax=(rows:Record<string,any>[]=[])=>(rows??[]).map(row=>pick(row,["code","description","rate","tax_rate_id","provider_id"]));
const adjustments=(rows:Record<string,any>[]=[])=>(rows??[]).map(row=>pick(row,["code","amount","promotion_id","description","provider_id"]));
const address=["first_name","last_name","company","address_1","address_2","city","country_code","province","postal_code","phone"];
const loadNativeDraft:DraftApprovalPlacementResolver=async(input,context)=>{
 if(input.operation!=="draft.complete"||input.cart_id!==null||input.actor.type!=="customer"||input.actor.id!==input.customer_id||input.resource_reference?.type!=="draft_order")throw new MedusaError(MedusaError.Types.NOT_ALLOWED,"Authenticated native Draft required");
 const actor=await resolveApprovalActor(context.container,input.company_id,input.actor.id);
 const view=await readDraftPurchase(context.container,{company_id:actor.company_id,customer_id:actor.customer_id,draft_order_id:input.resource_reference.id});
 if(view.order.id!==input.resource_reference.id||!view.order.is_draft_order||view.proposition_id!==input.proposition_id||view.revision!==input.resource_revision||view.acceptance_id!==input.acceptance_id)throw new MedusaError(MedusaError.Types.NOT_ALLOWED,"Draft resource or accepted revision changed");
 const {data}=await context.container.resolve(ContainerRegistrationKeys.QUERY).graph({entity:"order",fields:["id","is_draft_order","customer_id","currency_code","total","credit_line_total","subtotal","discount_total","tax_total","shipping_total","items.*","shipping_methods.*","raw_total","raw_credit_line_total","raw_subtotal","raw_discount_total","raw_tax_total","raw_shipping_total","items.raw_quantity","items.raw_unit_price","items.raw_compare_at_unit_price","items.raw_total","items.raw_subtotal","items.raw_tax_total","items.raw_discount_total","items.raw_original_total","items.raw_original_tax_total","items.adjustments.*","items.tax_lines.*","shipping_methods.raw_amount","shipping_methods.raw_total","shipping_methods.raw_subtotal","shipping_methods.raw_tax_total","shipping_methods.raw_discount_total","shipping_methods.adjustments.*","shipping_methods.tax_lines.*"],filters:{id:input.resource_reference.id}});
 if(data.length!==1||data[0].id!==view.order.id)throw new MedusaError(MedusaError.Types.NOT_ALLOWED,"Native Draft unavailable");
 const order={...view.order,...data[0]};
 // The native helper must provide exact raw aggregates; numeric projections are insufficient.
 if(order.raw_total==null||order.raw_credit_line_total==null||!order.is_draft_order||!/^[a-z]{3}$/.test(order.currency_code))throw new MedusaError(MedusaError.Types.NOT_ALLOWED,"Exact active native Draft totals required");
 const total=MathBN.add(order.raw_total,order.raw_credit_line_total).toFixed();amount(total);
 const snapshot=JSON.parse(JSON.stringify({schema_version:1,...actor,resource_reference:input.resource_reference,resource_revision:view.revision,proposition_id:view.proposition_id,acceptance_id:view.acceptance_id,draft_order_id:order.id,order_customer_id:order.customer_id,currency_code:order.currency_code,region_id:order.region_id,sales_channel_id:order.sales_channel_id,total,subtotal:order.raw_subtotal!=null?exact(order.raw_subtotal):undefined,discount_total:order.raw_discount_total!=null?exact(order.raw_discount_total):undefined,tax_total:order.raw_tax_total!=null?exact(order.raw_tax_total):undefined,shipping_total:order.raw_shipping_total!=null?exact(order.raw_shipping_total):undefined,items:(order.items??[]).map((item:Record<string,any>)=>({...pick(item,["id","variant_id","product_id","title","variant_title","variant_sku","quantity","unit_price","compare_at_unit_price","is_tax_inclusive","requires_shipping","is_discountable","total","subtotal","tax_total","discount_total","original_total","original_tax_total"]),tax_lines:tax(item.tax_lines),adjustments:adjustments(item.adjustments)})),shipping_methods:(order.shipping_methods??[]).map((row:Record<string,any>)=>({...pick(row,["id","name","shipping_option_id","amount","is_tax_inclusive","total","subtotal","tax_total","discount_total","data"]),tax_lines:tax(row.tax_lines),adjustments:adjustments(row.adjustments)})),shipping_address:pick(order.shipping_address,address),billing_address:pick(order.billing_address,address),promotions:(order.promotions??[]).map((row:Record<string,any>)=>pick(row,["id","code","type","is_automatic"]))}));
 const [approved]=await approvalService(context.container).listApprovals({company_id:actor.company_id,buyer_id:actor.buyer_id,resource_type:"draft_order",resource_id:order.id,status:"approved",consumed_order_id:null},{take:1});
 return {cart_id:null,resource_reference:{type:"draft_order",id:order.id},resource_revision:view.revision,proposition_id:view.proposition_id,acceptance_id:view.acceptance_id,currency_code:order.currency_code,amount:total,snapshot,...(approved?{approval_id:approved.id}:{})};
};
export const nativeDraftApprovalPlacementResolver:DraftApprovalPlacementResolver=async(input,context)=>{
 const {withPropositionLease}=await import("@mantajs/core/negotiation");
 return withPropositionLease(context.container,input.proposition_id,()=>loadNativeDraft(input,context));
};
export const resolveDraftApprovalPlacement:DraftApprovalPlacementResolver=(input,context)=>{
 const resolver=context.container.hasRegistration("approvalDraftPlacementResolver")?context.container.resolve<DraftApprovalPlacementResolver>("approvalDraftPlacementResolver"):nativeDraftApprovalPlacementResolver;
 return resolver(input,context);
};
export function assertDraftInput(input:DraftPlacementInput){
 if(!input.idempotency_key||input.cart_id!==null||input.resource_reference?.type!=="draft_order"||!input.resource_reference.id||input.actor?.type!=="customer"||input.actor.id!==input.customer_id||!input.company_id||input.operation!=="draft.complete"||!Number.isSafeInteger(input.resource_revision)||input.resource_revision<1||!input.proposition_id||!input.acceptance_id)throw new MedusaError(MedusaError.Types.NOT_ALLOWED,"Authenticated native Draft placement required");
}
export async function checkedDraftPlacement(input:DraftPlacementInput,context:B2BExtensionContext,resolver:DraftApprovalPlacementResolver=resolveDraftApprovalPlacement):Promise<Placement>{
 assertDraftInput(input);
 const actor=await resolveApprovalActor(context.container,input.company_id,input.actor.id),candidate=await resolver(input,context);
 if(candidate.cart_id!==null||candidate.resource_reference?.type!=="draft_order"||candidate.resource_reference.id!==input.resource_reference.id||candidate.resource_revision!==input.resource_revision||candidate.proposition_id!==input.proposition_id||candidate.acceptance_id!==input.acceptance_id)throw new MedusaError(MedusaError.Types.NOT_ALLOWED,"Draft approval candidate identity mismatch");
 const snapshot=JSON.parse(JSON.stringify(candidate.snapshot));
 return {...candidate,snapshot,...actor,snapshot_hash:approvalSnapshotHash(snapshot),idempotency_key:`approvals:${input.idempotency_key}`};
}

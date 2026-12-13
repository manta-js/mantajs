import {readCompanyPaymentAuthorization} from "@mantajs/core/lib/company-payment-authorization";
import {approvalDTO} from "../../../../../../../directory";
import type {AuthenticatedMedusaRequest,MedusaResponse} from "@medusajs/framework/http";
import {MedusaError} from "@medusajs/framework/utils";
import {requireCart} from "@mantajs/core/lib/context";
import {customerActor,approvalService} from "../../../../../../../helpers";
import {resolveApprovalPlacement,approvalSnapshotHash} from "../../../../../../../../extensions";

/** Advisory only: neither a GET nor an approved response reserves monthly autonomy. */
export async function GET(req:AuthenticatedMedusaRequest,res:MedusaResponse) {
 const actor=await customerActor(req),cart_id=req.params.cart_id;
 if(typeof cart_id!=="string" || !cart_id)throw new MedusaError(MedusaError.Types.INVALID_DATA,"Cart required");
 const cart=await requireCart(req.scope,actor.company_id,cart_id,actor.customer_id);
 const service=approvalService(req.scope);
 const resolved=await resolveApprovalPlacement({
  schema_version:1,operation:"cart.complete",commerce_type:"b2b",company_id:actor.company_id,
  customer_id:actor.customer_id,actor:{type:"customer",id:actor.customer_id},origin:"store",cart_id,
  currency_code:cart.currency_code,region_id:cart.region_id??null,sales_channel_id:cart.sales_channel_id??null,
  email:cart.email??null,items:[],total:null,
 },{container:req.scope});
 if(resolved.cart_id!==cart_id || resolved.currency_code!==cart.currency_code)throw new MedusaError(MedusaError.Types.NOT_ALLOWED,"Approval candidate scope mismatch");
 const budget=await service.monthlyAutonomy({company_id:actor.company_id,buyer_id:actor.buyer_id,currency_code:resolved.currency_code});
 const [record]=await service.listApprovals({company_id:actor.company_id,cart_id,status:["pending","approved"],consumed_order_id:null},{take:1});
 const anotherRequester=!!record && record.buyer_id!==actor.buyer_id;
 const payment=await readCompanyPaymentAuthorization(req.scope,{company_id:actor.company_id,customer_id:actor.customer_id,cart_id});
 const placementAllowed=actor.role==="admin" ? !record : anotherRequester ? false : await service.canPlace({
  ...resolved,...actor,snapshot_hash:approvalSnapshotHash(resolved.snapshot),idempotency_key:`manta-checkout:${cart_id}:placement`,
 });
 const can_place=placementAllowed && (payment.state==="none" || payment.resume_available);
 let request:Record<string,unknown>|null=null;
 if(record) {
  const summary={id:record.id,status:record.status,buyer_id:record.buyer_id};
  request=actor.role==="admin" || !anotherRequester
   ? {...approvalDTO(record),...summary}
   : summary;
 }
 res.json({
  resource_reference:{type:"cart",id:cart_id},cart_id,role:actor.role,buyer_id:actor.buyer_id,can_place,approval_required:actor.role==="employee" && !can_place,
  currency_code:resolved.currency_code,amount:resolved.amount,period:budget.period,
  limit:actor.role==="admin"?null:budget.limit,committed:budget.committed,reserved:budget.reserved,
  remaining:actor.role==="admin"?null:budget.remaining,request,
  ...(payment.state!=="none"&&!payment.resume_available?{blocked_reason:"payment_reconciliation"}:{}),
  ...(actor.role==="employee" && anotherRequester?{blocked_reason:"another_requester"}:{}),
 });
}

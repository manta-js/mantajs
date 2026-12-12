import { createHash } from "node:crypto";
import type { ApprovalPort, Actor, Placement, Receipt, Approval, Budget, Policy, Reservation } from "./types";
export const periodOf = (now:Date) => new Date(Date.UTC(now.getUTCFullYear(),now.getUTCMonth(),1)).toISOString();
export function amount(value:string):bigint {if(typeof value!=="string" || !/^(0|[1-9][0-9]{0,27})(\.[0-9]{1,12})?$/.test(value))throw new Error("Invalid exact amount");const [a,b=""]=value.split(".");return BigInt(a)*10n**12n+BigInt(b.padEnd(12,"0"));}
export function decimal(value:bigint):string {const s=value<0n?-value:value;const whole=s/10n**12n;const frac=(s%10n**12n).toString().padStart(12,"0").replace(/0+$/,"");return `${value<0n?"-":""}${whole}${frac?"."+frac:""}`;}
function scope(input:Placement,policy:Policy,budget:Budget) {
 if(!["admin","employee"].includes(input.role) || !/^[a-z]{3}$/.test(input.currency_code) || !input.snapshot_hash || !input.idempotency_key || !input.cart_id || !input.customer_id) throw new Error("Invalid placement");
 for(const field of ["company_id","buyer_id","currency_code"] as const) if(input[field]!==policy[field] || input[field]!==budget[field]) throw new Error("Company budget scope mismatch");
 amount(input.amount);amount(policy.limit);amount(budget.committed);amount(budget.reserved);
}
function matches(input:Placement,approval:Approval,policy:Policy,budget:Budget) {
 return approval.company_id===input.company_id && approval.buyer_id===input.buyer_id && approval.customer_id===input.customer_id && approval.cart_id===input.cart_id && approval.currency_code===input.currency_code && amount(approval.amount)===amount(input.amount) && approval.snapshot_hash===input.snapshot_hash && approval.period===budget.period && approval.policy_version===policy.version && approval.type==="admin";
}
function assertReceipt(reservation:Reservation|undefined,receipt:Receipt):asserts reservation is Reservation {
 if(!reservation || reservation.budget_id!==receipt.budget_id || reservation.generation!==receipt.generation) throw new Error("Stale reservation receipt");
}
export async function preparePlacement(port:ApprovalPort,input:Placement):Promise<Receipt|null> {
 if(input.role==="admin") return null;
 const policy=await port.policy(),budget=await port.budget();scope(input,policy,budget);
 const previous=await port.reservation(input.idempotency_key);
 if(previous && (previous.budget_id!==budget.id || previous.snapshot_hash!==input.snapshot_hash || amount(previous.amount)!==amount(input.amount) || previous.approval_id!==(input.approval_id??null))) throw new Error("Placement key conflict");
 if(previous && previous.status!=="released") return {id:previous.id,generation:previous.generation,budget_id:budget.id};
 const approval=await permitted(port,input,policy,budget,previous);
 const reservation:Reservation={id:previous?.id??port.id(),budget_id:budget.id,idempotency_key:input.idempotency_key,generation:(previous?.generation??0)+1,amount:decimal(amount(input.amount)),snapshot_hash:input.snapshot_hash,approval_id:input.approval_id??null,status:"held",order_id:null};
 await port.saveBudget({...budget,reserved:decimal(amount(budget.reserved)+amount(reservation.amount))});
 await port.saveReservation(reservation);
 if(approval) await port.saveApproval({...approval,reservation_id:reservation.id});
 return {id:reservation.id,generation:reservation.generation,budget_id:budget.id};
}
async function permitted(port:ApprovalPort,input:Placement,policy:Policy,budget:Budget,previous?:Reservation):Promise<Approval|undefined> {
 const active=await port.cartApproval(input.cart_id);
 if(active && (active.status==="pending" || active.id!==input.approval_id))throw new Error("Cart awaiting approval or explicit approved request");
 if(input.approval_id) {
  const approval=await port.approval(input.approval_id);
  if(!approval || approval.status!=="approved" || !matches(input,approval,policy,budget) || approval.consumed_order_id || (approval.reservation_id && approval.reservation_id!==previous?.id)) throw new Error("Approval unavailable for this candidate");
  return approval;
 }
 if(amount(policy.limit)===0n || amount(budget.committed)+amount(budget.reserved)+amount(input.amount)>amount(policy.limit))throw new Error("Monthly autonomy exceeded; approval required");
}
export async function canPlace(port:ApprovalPort,input:Placement):Promise<boolean> {
 if(input.role==="admin")return true;
 try {const policy=await port.policy(),budget=await port.budget();scope(input,policy,budget);
 const previous=await port.reservation(input.idempotency_key)??await port.reservationForSnapshot(input.snapshot_hash);
 if(previous && previous.status!=="released")return previous.budget_id===budget.id && previous.snapshot_hash===input.snapshot_hash && amount(previous.amount)===amount(input.amount) && previous.approval_id===(input.approval_id??null);
 await permitted(port,input,policy,budget,previous);return true;}catch{return false;}
}
export async function completePlacement(port:ApprovalPort,receipt:Receipt,order_id:string):Promise<void> {
 const reservation=await port.reservationById(receipt.id);assertReceipt(reservation,receipt);
 if(!order_id)throw new Error("Order required");
 if(reservation.status==="committed") {if(reservation.order_id!==order_id)throw new Error("Reservation already consumed");return;}
 if(reservation.status!=="held")throw new Error("Reservation released");
 const budget=await port.budget();if(budget.id!==receipt.budget_id)throw new Error("Budget scope mismatch");
 if(amount(budget.reserved)<amount(reservation.amount))throw new Error("Inconsistent reservation accounting");
 await port.saveBudget({...budget,reserved:decimal(amount(budget.reserved)-amount(reservation.amount)),committed:decimal(amount(budget.committed)+amount(reservation.amount))});
 await port.saveReservation({...reservation,status:"committed",order_id});
 if(reservation.approval_id) {const approval=await port.approval(reservation.approval_id);if(!approval || approval.reservation_id!==reservation.id || approval.consumed_order_id)throw new Error("Approval consumption conflict");await port.saveApproval({...approval,consumed_order_id:order_id});}
}
export async function compensatePlacement(port:ApprovalPort,receipt:Receipt):Promise<void> {
 const reservation=await port.reservationById(receipt.id);
 // Obsolete compensation cannot affect a newer retry generation.
 if(!reservation || reservation.generation!==receipt.generation)return;
 assertReceipt(reservation,receipt);if(reservation.status==="released")return;
 const budget=await port.budget();if(budget.id!==receipt.budget_id)throw new Error("Budget scope mismatch");
 const field=reservation.status==="held"?"reserved":"committed";
 if(amount(budget[field])<amount(reservation.amount))throw new Error("Inconsistent compensation accounting");
 await port.saveBudget({...budget,[field]:decimal(amount(budget[field])-amount(reservation.amount))});
 await port.saveReservation({...reservation,status:"released",order_id:null});
 if(reservation.approval_id) {const approval=await port.approval(reservation.approval_id);if(approval?.reservation_id===reservation.id)await port.saveApproval({...approval,reservation_id:null,consumed_order_id:null});}
}
export async function requestApproval(port:ApprovalPort,input:Placement):Promise<Approval> {
 const policy=await port.policy(),budget=await port.budget();scope(input,policy,budget);
 if(input.role!=="employee")throw new Error("Company Admin buys without approval");
 const id=`appr_${createHash("sha256").update(JSON.stringify([input.company_id,input.buyer_id,input.cart_id,input.snapshot_hash,decimal(amount(input.amount)),input.currency_code,budget.period,policy.version])).digest("hex").slice(0,32)}`;
 const existing=await port.approval(id);if(existing)return existing;
 const approval:Approval={id,company_id:input.company_id,buyer_id:input.buyer_id,customer_id:input.customer_id,cart_id:input.cart_id,currency_code:input.currency_code,amount:decimal(amount(input.amount)),snapshot:input.snapshot,snapshot_hash:input.snapshot_hash,period:budget.period,policy_version:policy.version,status:"pending",type:"admin",handled_by:null,handled_at:null,invalidated_by:null,invalidated_at:null,reservation_id:null,consumed_order_id:null};
 await port.saveApproval(approval);await port.outbox({id:`${id}:pending`,event:"approval.pending",approval_id:id,company_id:input.company_id,buyer_id:input.buyer_id,status:"pending"});return approval;
}
export async function decideApproval(port:ApprovalPort,input:{id:string;actor:Actor;status:"approved"|"rejected"}):Promise<Approval> {
 const approval=await port.approval(input.id);
 if(!approval || input.actor.role!=="admin" || input.actor.company_id!==approval.company_id || input.actor.buyer_id===approval.buyer_id || input.actor.customer_id===approval.customer_id)throw new Error("Distinct Company Admin required");
 if(!["approved","rejected"].includes(input.status))throw new Error("Invalid approval decision");
 if(approval.status===input.status && approval.handled_by===input.actor.buyer_id)return approval;
 if(approval.status!=="pending")throw new Error("Approval already decided");
 const policy=await port.policy(),budget=await port.budget();
 if(approval.period!==budget.period || approval.policy_version!==policy.version)throw new Error("Approval policy or period changed");
 const updated={...approval,status:input.status,handled_by:input.actor.buyer_id,handled_at:new Date().toISOString()};
 await port.saveApproval(updated);await port.outbox({id:`${approval.id}:${input.status}`,event:`approval.${input.status}`,approval_id:approval.id,company_id:approval.company_id,buyer_id:approval.buyer_id,status:"pending"});return updated;
}

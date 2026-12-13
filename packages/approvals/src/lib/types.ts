export type ResourceReference = {type:"cart";id:string}|{type:"draft_order";id:string};
/** Missing reference is supported only for historical real Cart records. */
export type ResourceIdentity = {cart_id:string|null;resource_reference?:ResourceReference;resource_revision?:number;proposition_id?:string;acceptance_id?:string};
export type Actor = {company_id:string;buyer_id:string;customer_id:string;role:"admin"|"employee"};
export type Placement = Actor & ResourceIdentity & {currency_code:string;amount:string;snapshot:Readonly<Record<string,unknown>>;snapshot_hash:string;idempotency_key:string;approval_id?:string};
export type Policy = {id:string;company_id:string;buyer_id:string;currency_code:string;limit:string;version:number};
export type Budget = {id:string;company_id:string;buyer_id:string;currency_code:string;period:string;reserved:string;committed:string};
export type Approval = ResourceIdentity & {id:string;company_id:string;buyer_id:string;customer_id:string;currency_code:string;amount:string;snapshot:Readonly<Record<string,unknown>>;snapshot_hash:string;period:string;policy_version:number;policy_limit?:string;status:"pending"|"approved"|"rejected"|"invalidated";type:"admin"|"sales_manager";handled_by:string|null;handled_at:string|null;invalidated_by:string|null;invalidated_at:string|null;reservation_id:string|null;consumed_order_id:string|null};
export type Reservation = ResourceIdentity & {id:string;budget_id:string;policy_version:number;idempotency_key:string;generation:number;amount:string;snapshot_hash:string;approval_id:string|null;status:"held"|"committed"|"released";order_id:string|null};
export type Receipt = {id:string;generation:number;budget_id:string};
export type Outbox = {resource_reference?:ResourceReference;resource_revision?:number;proposition_id?:string;acceptance_id?:string;id:string;event:string;approval_id:string;company_id:string;buyer_id:string;status:"pending"|"processing"|"failed"|"sent";claim_token?:string;attempts?:number;total_attempts?:number};
/** Port methods run inside ONE native transaction with the budget row locked. */
export interface ApprovalPort {
 resourceReservation?(reference:ResourceReference):Promise<Reservation|undefined>; resourceApproval?(reference:ResourceReference):Promise<Approval|undefined>;
 policy():Promise<Policy>; budget():Promise<Budget>; saveBudget(value:Budget):Promise<void>;
 reservation(key:string):Promise<Reservation|undefined>; reservationById(id:string):Promise<Reservation|undefined>; reservationForSnapshot(hash:string):Promise<Reservation|undefined>; cartReservation(cart_id:string):Promise<Reservation|undefined>; saveReservation(value:Reservation):Promise<void>;
 approval(id:string):Promise<Approval|undefined>; cartApproval(cart_id:string):Promise<Approval|undefined>; saveApproval(value:Approval):Promise<void>;
 outbox(value:Outbox):Promise<void>; id():string;
}

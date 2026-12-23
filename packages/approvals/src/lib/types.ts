export type Actor = {
  company_id: string;
  buyer_id: string;
  customer_id: string;
  role: "admin" | "member";
};
export type Placement = Actor & {
  verify_existing_hold?: boolean;
  cart_id: string;
  currency_code: string;
  amount: string;
  snapshot: Readonly<Record<string, unknown>>;
  snapshot_hash: string;
  idempotency_key: string;
  approval_id?: string;
  executor?: Actor;
};
export type PolicyMode = "unlimited" | "always" | "per_order" | "monthly";
export type Policy = {
  id: string;
  company_id: string;
  buyer_id: string;
  currency_code: string;
  limit: string;
  mode: PolicyMode;
  version: number;
};
export type Budget = {
  id: string;
  company_id: string;
  buyer_id: string;
  currency_code: string;
  period: string;
  reserved: string;
  committed: string;
};
export type Decision = {
  id: string;
  actor: Actor;
  status: "approved" | "rejected";
  rejection_reason?: string;
};
export type Approval = {
  rejection_reason?: string;
  id: string;
  company_id: string;
  buyer_id: string;
  customer_id: string;
  cart_id: string;
  currency_code: string;
  amount: string;
  snapshot: Readonly<Record<string, unknown>>;
  snapshot_hash: string;
  period: string;
  policy_version: number;
  status: "pending" | "approved" | "rejected" | "invalidated";
  type: "admin" | "sales_manager";
  handled_by: string | null;
  handled_at: string | null;
  invalidated_by: string | null;
  invalidated_at: string | null;
  reservation_id: string | null;
  consumed_order_id: string | null;
};
export type Reservation = {
  executor_buyer_id?: string;
  id: string;
  budget_id: string;
  idempotency_key: string;
  generation: number;
  amount: string;
  snapshot_hash: string;
  approval_id: string | null;
  status: "held" | "committed" | "released";
  order_id: string | null;
};
export type Receipt = { id: string; generation: number; budget_id: string };
export type Outbox = {
  id: string;
  event: string;
  approval_id: string;
  company_id: string;
  buyer_id: string;
  status: "pending" | "sent";
};
/** Port methods run inside ONE native transaction with the budget row locked. */
export interface ApprovalPort {
  policy(): Promise<Policy>;
  budget(): Promise<Budget>;
  saveBudget(value: Budget): Promise<void>;
  reservation(key: string): Promise<Reservation | undefined>;
  reservationById(id: string): Promise<Reservation | undefined>;
  reservationForSnapshot(hash: string): Promise<Reservation | undefined>;
  saveReservation(value: Reservation): Promise<void>;
  approval(id: string): Promise<Approval | undefined>;
  cartApproval(cart_id: string): Promise<Approval | undefined>;
  saveApproval(value: Approval): Promise<void>;
  outbox(value: Outbox): Promise<void>;
  id(): string;
}

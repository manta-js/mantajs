import type { Row } from "./api";
export type BuyerOnboardingDelivery = { status: "pending" | "sent" | "not_sent" | "failed" | "unknown"; reason?: string; notification_id?: string; at?: string };
export type BuyerOnboardingReceipt =
  | { mode: "granted"; buyer: Row; customer: { id: string; has_account: true }; already_active?: boolean; delivery: BuyerOnboardingDelivery }
  | { mode: "invited"; invitation: Row; invitation_url?: string; delivery: BuyerOnboardingDelivery };

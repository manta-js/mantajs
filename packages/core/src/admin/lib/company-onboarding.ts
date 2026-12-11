import type { Row } from "./api";
export type BuyerOnboardingDelivery = { status: "pending" | "sent" | "not_sent" | "failed" | "unknown"; reason?: string; notification_id?: string; at?: string };
export type BuyerOnboardingReceipt =
  | { mode: "invited"; invitation: Row; invitation_url?: string; delivery: BuyerOnboardingDelivery };

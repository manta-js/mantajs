import type { Row } from "./api";

const INACTIVE_AFTER_MS = 15 * 24 * 60 * 60 * 1000;

// Display only. An inactive cart still accepts the same actions as an open one.
export function cartStatus(cart: Row, now = Date.now()) {
  if (cart.completed_at) return "completed";
  switch (cart.purchase_state?.state) {
    case "held": return "held";
    case "transferred": return "transferred";
    case "open": {
      const last = Date.parse(cart.last_activity_at ?? cart.updated_at ?? cart.created_at);
      if (!Number.isFinite(last)) return "unknown";
      return now - last >= INACTIVE_AFTER_MS ? "abandoned" : "active";
    }
    default: return "unknown";
  }
}

export function negotiationStatusColor(status: string): "green" | "blue" | "red" | "orange" | "grey" {
  if (status === "confirmed") return "green";
  if (status === "published") return "blue";
  if (["withdrawn", "cancelled", "customer_rejected", "merchant_rejected"].includes(status)) return "red";
  if (["requested", "changes_requested"].includes(status)) return "orange";
  return "grey";
}

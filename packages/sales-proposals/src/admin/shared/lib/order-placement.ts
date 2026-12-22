type ConfirmedProposal = {
  status: string;
  order_id?: string;
  confirmed_at?: string;
  history?: { action: string; created_at?: string; order_total?: unknown }[];
};

/** A draft, an acceptance and a payment can all predate the final conversion. */
export function orderPlacement(orderId: string, rows: ConfirmedProposal[]) {
  const proposal = rows.find(row => row.order_id === orderId && row.status === "confirmed");
  const event = proposal?.history?.slice().reverse().find(row => row.action === "confirmed");
  const at = proposal?.confirmed_at ?? event?.created_at;
  if (!at || !Number.isFinite(Date.parse(at))) return;
  const amount = event?.order_total;
  const total = typeof amount === "number" || (typeof amount === "string" && amount.trim())
    ? Number(amount) : NaN;
  return { at, total: Number.isFinite(total) ? total : undefined };
}

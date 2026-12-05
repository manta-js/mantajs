export type StockCount = {
  id: string;
  type: "count";
  status: "draft" | "to_reconcile" | "resolved";
  created_at: string;
  counted_at: string;
  validated_at: string | null;
  validation_actor: { id: string; name: string } | null;
  company: { id: string; name: string };
  store: { id: string; name: string };
  creator: { id: string; name: string };
  lines: {
    variant_id: string;
    product: string;
    variant: string;
    expected: number;
    counted: number;
    variance: number;
  }[];
  explanation: {
    reason: string;
    actor: { id: string; name: string };
    date: string;
  } | null;
};
export const countStatus = (s: StockCount["status"]) =>
  ({ draft: "Draft", to_reconcile: "To reconcile", resolved: "Resolved" })[s];

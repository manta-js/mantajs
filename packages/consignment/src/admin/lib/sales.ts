import type { RequestLine } from "./requests";
export type SalesReport = {
  id: string;
  type: "sales_report";
  status: string;
  created_at: string;
  declared_at: string;
  validated_at: string | null;
  period_start: string;
  period_end: string;
  company: { id: string; name: string };
  store: { id: string; name: string };
  declarant: { name: string };
  lines: RequestLine[];
  order: null | {
    id: string;
    total: number;
    currency_code: string;
    display_id: number;
  };
};
export const periodLabel = (p: { start: string; end: string } | null) =>
  p ? `${p.start} – ${p.end}` : "—";

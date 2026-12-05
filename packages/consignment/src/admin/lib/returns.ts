import type { RequestLine, Shipment } from "./requests";
export type UnsoldReturn = {
  id: string;
  type: "return";
  status: string;
  created_at: string;
  company: { id: string; name: string };
  store: { id: string; name: string };
  creator: { name: string };
  lines: RequestLine[];
  preparation_target_id: string | null;
  logistics_started: boolean;
  shipment: Shipment | null;
};

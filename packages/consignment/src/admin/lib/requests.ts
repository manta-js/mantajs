export type RequestLine = {
  variant_id: string;
  product: string;
  variant: string;
  quantity: number;
};
export type Request = {
  preparation_source_id: string | null;
  logistics_started: boolean;
  shipment: Shipment | null;
  id: string;
  status: string;
  created_at: string;
  company: { id: string; name: string };
  store: { id: string; name: string };
  lines: RequestLine[];
  approval: null | { actor: { name: string }; date: string };
  rejection: null | { actor: { name: string }; date: string; reason: string };
  cancelled_at: string | null;
};
export const stateLabel = (status: string) =>
  status.charAt(0).toUpperCase() + status.slice(1);
export const dateLabel = (date: string) =>
  new Date(date).toLocaleString("en-GB", { timeZone: "UTC" }) + " UTC";
export type Shipment = {
  packed_at: string;
  shipped_at: string | null;
  delivered_at: string | null;
  source: { name: string };
  target: { name: string };
};

export const operationLabel = (request: Request) =>
  request.shipment?.delivered_at
    ? "Received"
    : request.shipment?.shipped_at
      ? "Shipped"
      : request.shipment?.packed_at
        ? "Prepared"
        : stateLabel(request.status);

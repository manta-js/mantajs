import Medusa from "@medusajs/js-sdk";
export const sdk = new Medusa({ baseUrl: "/", auth: { type: "session" } });
export type Store = {
  id: string;
  name: string;
  company: { id: string; name: string };
  last_sales_period: { start: string; end: string } | null;
};

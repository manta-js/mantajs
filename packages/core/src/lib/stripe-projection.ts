import type { MedusaResponse } from "@medusajs/framework/http";

export const stripeProvider = "pp_stripe_stripe";

// Only the response that prepared or resumed a payment as its owner may
// contain the corresponding intent secret. Other company members can read carts.
const handoffs = new WeakMap<MedusaResponse, string>();
export function allowStripeHandoff(res: MedusaResponse, sessionId: string) {
  handoffs.set(res, sessionId);
  res.setHeader("Cache-Control", "private, no-store");
}

const relations = [
  "cart", "carts", "order", "orders", "payment_collection", "payment_collections",
  "payments", "payment_sessions", "payment_session",
];

export function projectStripePayments(body: any, allowed?: string): any {
  if (!body || typeof body !== "object") return body;
  if (Array.isArray(body)) return body.map(item => projectStripePayments(item, allowed));
  let output = body;
  for (const key of relations) {
    if (!body[key]) continue;
    if (output === body) output = { ...body };
    output[key] = projectStripePayments(body[key], allowed);
  }
  if (body.provider_id !== stripeProvider) return output;
  const { data, client_data, context, ...safe } = output;
  const secret = data?.client_secret;
  const reveal = allowed && allowed === body.id &&
    ["pending", "requires_more", "error"].includes(body.status) &&
    typeof secret === "string" && data?.id && data.metadata?.session_id === body.id &&
    secret.startsWith(data.id + "_secret_");
  return { ...safe, data: reveal ? { client_secret: secret } : {} };
}

export function protectStripeSessions(res: MedusaResponse) {
  const json = res.json.bind(res);
  res.json = (body) => json(projectStripePayments(body, handoffs.get(res)));
}

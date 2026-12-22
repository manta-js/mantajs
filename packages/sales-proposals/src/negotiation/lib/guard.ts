import { assertPrivateDraftConversion } from "./private-draft-conversion";
import type {
  MedusaRequest,
  MedusaResponse,
  MedusaNextFunction,
} from "@medusajs/framework/http";
import { MedusaError } from "@medusajs/framework/utils";
import { normalizeStorePath } from "@mantajs/core/lib/policy";
import { service, query } from "./context";
export async function propositionGuard(
  req: MedusaRequest,
  res: MedusaResponse,
  next: MedusaNextFunction,
) {
  const path = normalizeStorePath(req.originalUrl);
  const store = /^\/store\//i.test(path);
  if (store) res.setHeader("Cache-Control", "private, no-store");
  if (/^\/(?:admin\/b2b|store\/b2b)\/sales-proposals(?:\/|$)/i.test(path)) return next();
  let orderId =
    path.match(/^\/admin\/(?:b2b\/)?(?:draft-orders|orders)\/([^/]+)/i)?.[1] ??
    (req.body as any)?.order_id;
  const scopedOrder = path.match(
    /^\/store\/b2b\/orders\/([^/]+)/i,
  )?.[1];
  if (scopedOrder) orderId = scopedOrder;
  const collectionId = path.match(
    /^\/(?:admin|store)\/payment-collections\/([^/]+)/i,
  )?.[1];
  if (collectionId) {
    const { data } = await query(req.scope).graph({
      entity: "order_payment_collection",
      fields: ["order_id"],
      filters: { payment_collection_id: collectionId },
    });
    if (data[0]) orderId = (data[0] as any).order_id;
  }
  if (!orderId) return next();
  const [p] = await service(req.scope).listPropositions({
    draft_order_id: orderId,
  });
  if (!p) {
    if (req.method === "POST" && /^\/admin\/draft-orders\/[^/]+\/convert-to-order\/?$/i.test(path))
      await assertPrivateDraftConversion(req.scope, orderId);
    // A Cart transfer draft before its proposition exists (or left in needs_recovery)
    // is invisible to Store and read-only to Admin native routes.
    const [transfer] = await service(req.scope).listCartTransfers(
      { draft_order_id: orderId },
      { take: 1 },
    );
    if (transfer && store)
      throw new MedusaError(MedusaError.Types.NOT_FOUND, "Order not found");
    if (transfer && req.method !== "GET")
      throw new MedusaError(
        MedusaError.Types.FORBIDDEN,
        "This draft belongs to an unfinished cart transfer",
      );
    return next();
  }
  if (store && collectionId)
    throw new MedusaError(
      MedusaError.Types.FORBIDDEN,
      "Use the company proposition confirmation API",
    );
  const publishedProof =
    scopedOrder &&
    p.status === "published" &&
    p.published_snapshot &&
    (!p.expires_at || Date.parse(String(p.expires_at)) > Date.now()) &&
    /^\/store\/b2b\/orders\/[^/]+\/bank-transfer-proof(?:\/[^/]+\/download)?$/i.test(
      path,
    );
  if (scopedOrder && p.status !== "confirmed" && !publishedProof)
    throw new MedusaError(
      MedusaError.Types.NOT_FOUND,
      "Order is not confirmed",
    );
  if (!store && req.method !== "GET") {
    if (
      p.stage === "preparation" &&
      /^\/admin\/b2b\/draft-orders\//i.test(path) &&
      !/\/convert-to-order\/?$/i.test(path) &&
      !(req.method === "DELETE" && !path.toLowerCase().includes("/edit"))
    )
      return next();
    if (
      /^\/admin\/draft-orders\//i.test(path) ||
      p.status !== "confirmed"
    )
      throw new MedusaError(
        MedusaError.Types.FORBIDDEN,
        "Manage this draft through its company proposition",
      );
  }
  return next();
}

import type {
  MedusaRequest,
  MedusaResponse,
  MedusaNextFunction,
} from "@medusajs/framework/http";
import {
  ContainerRegistrationKeys,
  MedusaError,
} from "@medusajs/framework/utils";
import { normalizeStorePath } from "@mantajs/core/lib/policy";

export async function nativePaymentGuard(
  req: MedusaRequest,
  res: MedusaResponse,
  next: MedusaNextFunction,
) {
  const collectionId = normalizeStorePath(req.originalUrl).match(
    /^\/store\/payment-collections\/([^/]+)(?:\/|$)/i,
  )?.[1];
  if (!collectionId) return next();
  res.setHeader("Cache-Control", "private, no-store");
  const query = req.scope.resolve(ContainerRegistrationKeys.QUERY);
  const { data: links } = await query.graph({
    entity: "order_payment_collection",
    fields: ["order_id"],
    filters: { payment_collection_id: collectionId },
  });
  const orderIds = [...new Set(links.map((link: any) => link.order_id))];
  if (!orderIds.length) return next();
  const deny = () => {
    throw new MedusaError(
      MedusaError.Types.FORBIDDEN,
      "Use the company-scoped payment schedule API",
    );
  };
  const [binding] = await req.scope
    .resolve<any>("b2b_core")
    .listOrderContexts({ order_id: orderIds });
  if (binding) deny();
  const [schedule] = await req.scope
    .resolve<any>("b2b_company_payment_options")
    .listOrderPaymentSchedules({ order_id: orderIds });
  if (schedule) deny();
  const { data: orders } = await query.graph({
    entity: "order",
    fields: ["id", "metadata"],
    filters: { id: orderIds },
  });
  if (orders.some((order: any) => order.metadata?.b2b_context)) deny();
  return next();
}

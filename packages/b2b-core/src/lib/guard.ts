import type {
  MedusaRequest,
  MedusaResponse,
  MedusaNextFunction,
} from "@medusajs/framework/http";
import {
  ContainerRegistrationKeys,
  MedusaError,
} from "@medusajs/framework/utils";
import { getOrdersListWorkflow } from "@medusajs/medusa/core-flows";
import { core, fail, getCart } from "./context";
import {
  orderAttributionFilter,
  scopedOrderFilters,
} from "./order-segmentation";
import { validateAndTransformQuery } from "@medusajs/framework/http";
import { StoreGetOrdersParams } from "@medusajs/medusa/api/store/orders/validators";
import { listTransformQueryConfig } from "@medusajs/medusa/api/store/orders/query-config";
const nativeOrderQuery = validateAndTransformQuery(
  StoreGetOrdersParams,
  listTransformQueryConfig,
);
import { isReservedInput, normalizeStorePath } from "./policy";
import { companyOriginOrderId } from "./native-segmentation";
export async function personalOrders(req: MedusaRequest, res: MedusaResponse) {
  const customerId = (req as any).auth_context?.actor_id;
  if (!customerId)
    throw new MedusaError(
      MedusaError.Types.UNAUTHORIZED,
      "Sign in to view orders",
    );
  let validationError: unknown;
  await nativeOrderQuery(req as any, res as any, (error?: unknown) => {
    validationError = error;
  });
  if (validationError) throw validationError;
  const {
    skip: offset,
    take: limit,
    ...pagination
  } = req.queryConfig.pagination;
  const filters = scopedOrderFilters(
    req.filterableFields ?? {},
    {
      customer_id: customerId,
      is_draft_order: false,
    },
    orderAttributionFilter({ type: "personal" }),
  );
  const { result } = await getOrdersListWorkflow(req.scope).run({
    input: {
      fields: req.queryConfig.fields,
      variables: {
        filters,
        skip: offset,
        take: limit,
        ...pagination,
      },
    },
  });
  const rows = Array.isArray(result) ? result : result.rows;
  return res.json({
    orders: rows,
    count: Array.isArray(result) ? rows.length : result.metadata.count,
    offset,
    limit,
  });
}
export async function nativeGuard(
  req: MedusaRequest,
  res: MedusaResponse,
  next: MedusaNextFunction,
) {
  res.setHeader("Cache-Control", "private, no-store");
  const path = normalizeStorePath(req.originalUrl);
  if (/^\/store\/b2b\//i.test(path)) return next();
  if (req.method !== "GET" && isReservedInput(req.body))
    fail("Business attribution is server-controlled");
  const fields = String(req.query.fields ?? "");
  if (/(?:^|[,.+*])(?:orders|carts|payment_collections)(?:[,.]|$)/.test(fields))
    fail("Use the scoped history API for commerce relations");
  if (path.toLowerCase() === "/store/orders" && req.method === "GET")
    return personalOrders(req, res);
  const cartId =
    path.match(/^\/store\/carts\/([^/]+)/i)?.[1] ??
    (req.body as any)?.cart_id ??
    (req.query as any)?.cart_id;
  if (cartId) {
    const [ctx] = await core(req.scope).listCartContexts({ cart_id: cartId });
    const cart = await getCart(req.scope, cartId).catch(() => null);
    if (ctx || cart?.metadata?.b2b_context)
      fail("Use the company-scoped cart API");
  }
  const orderId =
    path.match(/^\/store\/orders\/([^/]+)/i)?.[1] ??
    (req.body as any)?.order_id;
  if (orderId) {
    const { data } = await req.scope
      .resolve(ContainerRegistrationKeys.QUERY)
      .graph({
        entity: "order",
        fields: ["id", "metadata"],
        filters: { id: orderId },
      });
    if ((data[0] as any)?.metadata?.b2b_context)
      fail("Use the company-scoped order API");
    // Attributed or pending placement: the same Company origin as Admin.
    if (await companyOriginOrderId(req.scope, orderId))
      fail("Use the company-scoped order API");
  }
  const pcId = path.match(/^\/store\/payment-collections\/([^/]+)/i)?.[1];
  if (pcId) {
    const { data } = await req.scope
      .resolve(ContainerRegistrationKeys.QUERY)
      .graph({
        entity: "payment_collection",
        fields: [
          "id",
          "cart.id",
          "cart.metadata",
          "order.id",
          "order.metadata",
        ],
        filters: { id: pcId },
      });
    const paymentCart = (data[0] as any)?.cart;
    const [binding] = paymentCart?.id
      ? await core(req.scope).listCartContexts({ cart_id: paymentCart.id })
      : [];
    const paymentOrder = (data[0] as any)?.order;
    const [orderBinding] = paymentOrder?.id
      ? await core(req.scope).listOrderContexts({ order_id: paymentOrder.id })
      : [];
    if (
      binding ||
      paymentCart?.metadata?.b2b_context ||
      orderBinding ||
      paymentOrder?.metadata?.b2b_context
    )
      fail("Use the company-scoped payment API");
  }
  return next();
}

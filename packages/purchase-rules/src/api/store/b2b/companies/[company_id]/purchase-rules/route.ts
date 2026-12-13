import type {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http";
import { MedusaError } from "@medusajs/framework/utils";
import { requireCompany } from "@mantajs/core/lib/context";
import { effectiveQuantity, evaluateQuantities } from "../../../../../../lib/lists-runtime";
export async function GET(
  req: AuthenticatedMedusaRequest,
  res: MedusaResponse,
) {
  const { actor_type, actor_id } = req.auth_context ?? {};
  if (actor_type !== "customer" || !actor_id)
    throw new MedusaError(
      MedusaError.Types.UNAUTHORIZED,
      "Authentication required",
    );
  await requireCompany(req.scope, req.params.company_id, actor_id);
  const context = (req as AuthenticatedMedusaRequest & {publishable_key_context?: {sales_channel_ids?: unknown}}).publishable_key_context;
  const allowed = context?.sales_channel_ids;
  if (!Array.isArray(allowed) || !allowed.length || allowed.some((id: unknown) => typeof id !== "string" || !/^[a-zA-Z0-9_-]{1,120}$/.test(id)))
    throw new MedusaError(MedusaError.Types.FORBIDDEN, "A scoped storefront key is required");
  const requestedChannel = req.query.sales_channel_id;
  const channels = requestedChannel === undefined ? allowed as string[] : typeof requestedChannel === "string" ? [requestedChannel] : requestedChannel;
  if (!Array.isArray(channels) || !channels.length || channels.some((id: unknown) => typeof id !== "string" || !allowed.includes(id)))
    throw new MedusaError(MedusaError.Types.FORBIDDEN, "Sales channel not available");
  const catalog = {sales_channel_ids:[...new Set(channels as string[])]};
  const productId = req.query.product_id;
  const rawIds = req.query.variant_ids ?? req.query["variant_ids[]"];
  const batch = rawIds !== undefined;
  const identifier = /^[a-zA-Z0-9_-]{1,120}$/;
  if ((productId !== undefined || !batch) && (typeof productId !== "string" || !identifier.test(productId)))
    throw new MedusaError(MedusaError.Types.INVALID_DATA, "product_id is required or must be a valid ID");
  const variantId = req.query.variant_id;
  if (batch) {
    const requested = typeof rawIds === "string" ? [rawIds] : rawIds;
    if (variantId !== undefined || !Array.isArray(requested) || !requested.length || requested.length > 100 || requested.some(id => typeof id !== "string" || !identifier.test(id)))
      throw new MedusaError(MedusaError.Types.INVALID_DATA, "Provide 1 to 100 valid variant_ids without variant_id");
    const ids = [...new Set(requested as string[])];
    const evaluated = await evaluateQuantities(req.scope, req.params.company_id, ids.map(variant_id => ({variant_id, quantity:1})), catalog);
    if (productId && evaluated.some(row => row.product_id !== productId))
      throw new MedusaError(MedusaError.Types.INVALID_DATA, "Variant does not belong to product");
    res.setHeader("Cache-Control", "private, no-store");
    res.json({
      ...(productId ? {product_id:productId} : {}),
      aggregation:"variant",
      variants:evaluated.map(({product_id,variant_id,quantity_multiple,enabled,source,rule_key,policy_version}) => ({product_id,variant_id,quantity_multiple,enabled,source,rule_key,policy_version})),
    });
    return;
  }
  if (variantId !== undefined && (typeof variantId !== "string" || !identifier.test(variantId)))
    throw new MedusaError(MedusaError.Types.INVALID_DATA,"Invalid variant_id");
  const rule = await effectiveQuantity(
    req.scope,
    req.params.company_id,
    productId as string,
    variantId as string | undefined,
    catalog,
  );
  res.setHeader("Cache-Control", "private, no-store");
  res.json({
    product_id: productId,
    variant_id: variantId ?? null,
    quantity_multiple: Number(rule.value),
    minimum_quantity: Number(rule.value), // Deprecated multiple alias.
    aggregation: "variant",
    ...(variantId ? {} : {applies_to:"all_product_variants",deprecated_product_query:true}),
    ...rule,
  });
}

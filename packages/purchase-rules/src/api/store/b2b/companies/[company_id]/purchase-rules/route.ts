import type {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http";
import { MedusaError } from "@medusajs/framework/utils";
import { requireCompany } from "@mantajs/core/lib/context";
import { effectiveQuantity } from "../../../../../../lib/lists-runtime";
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
  const productId = req.query.product_id;
  if (
    typeof productId !== "string" ||
    !/^[a-zA-Z0-9_-]{1,120}$/.test(productId)
  )
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      "product_id is required",
    );
  const rule = await effectiveQuantity(
    req.scope,
    req.params.company_id,
    productId,
  );
  res.setHeader("Cache-Control", "private, no-store");
  res.json({
    product_id: productId,
    minimum_quantity: Number(rule.value),
    aggregation: "product_all_variants",
    ...rule,
  });
}

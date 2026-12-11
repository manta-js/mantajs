import { purchaseRulesEnabled } from "./settings";
import { evaluateQuantities } from "./lists-runtime";
import { ContainerRegistrationKeys } from "@medusajs/framework/utils";
import type {
  AuthenticatedMedusaRequest,
  MedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http";
import { MedusaError } from "@medusajs/framework/utils";
import { z } from "@medusajs/framework/zod";
import { requireCart } from "@mantajs/core/lib/context";
import {
  currentPolicy,
  rules,
  evaluateCartMinimum,
  writeMinimumSchema,
} from "./runtime";
import { resolvePurchaseRulesAdminActor } from "./authorize-admin";
import { setPurchaseMinimumWorkflow } from "../workflows";
const querySchema = z
  .object({
    scope: z.enum(["shop", "company", "cart"]),
    scope_id: z.string().regex(/^[a-zA-Z0-9_-]{1,120}$/),
    currency_code: z.string().regex(/^[a-z]{3}$/),
    limit: z.coerce.number().int().min(1).max(100).default(20),
    offset: z.coerce.number().int().min(0).default(0),
  })
  .strict();
function customerActor(req: MedusaRequest) {
  const auth = (req as AuthenticatedMedusaRequest).auth_context;
  if (auth?.actor_type !== "customer" || !auth.actor_id)
    throw new MedusaError(
      MedusaError.Types.UNAUTHORIZED,
      "Authentication required",
    );
  return auth.actor_id;
}
export async function adminGetMinimum(req: MedusaRequest, res: MedusaResponse) {
  await resolvePurchaseRulesAdminActor(req);
  const parsed = querySchema.safeParse(req.query);
  if (!parsed.success)
    throw new MedusaError(MedusaError.Types.INVALID_DATA, parsed.error.message);
  const { scope, scope_id, currency_code, limit, offset } = parsed.data;
  if (scope === "shop" && scope_id !== "default")
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      "Shop scope_id must be default",
    );
  const current = await currentPolicy(
    req.scope,
    scope,
    scope_id,
    currency_code,
  );
  const [history, count] = await rules(
    req.scope,
  ).listAndCountPurchaseMinimumVersions(
    { scope, scope_id, currency_code },
    { order: { version: "DESC" }, take: limit, skip: offset },
  );
  res.setHeader("Cache-Control", "private, no-store");
  res.json({
    policy: current ?? null,
    history,
    count,
    limit,
    offset,
    enabled: await purchaseRulesEnabled(req.scope),
  });
}
export async function adminSetMinimum(req: MedusaRequest, res: MedusaResponse) {
  const identity = await resolvePurchaseRulesAdminActor(req);
  const parsed = writeMinimumSchema.safeParse(req.body);
  if (!parsed.success)
    throw new MedusaError(MedusaError.Types.INVALID_DATA, parsed.error.message);
  const { result } = await setPurchaseMinimumWorkflow(req.scope).run({
    input: { ...parsed.data, ...identity },
  });
  res.setHeader("Cache-Control", "private, no-store");
  res.status(200).json({ policy: result });
}
export async function storeCartMinimum(
  req: MedusaRequest,
  res: MedusaResponse,
) {
  const customerId = customerActor(req);
  const { company_id, cart_id } = req.params;
  await requireCart(req.scope, company_id, cart_id, customerId);
  const minimum = await evaluateCartMinimum(req.scope, cart_id, company_id);
  res.setHeader("Cache-Control", "private, no-store");
  const { data } = await req.scope
    .resolve(ContainerRegistrationKeys.QUERY)
    .graph({
      entity: "cart",
      filters: { id: cart_id },
      fields: ["items.variant_id", "items.quantity"],
    });
  const quantities = await evaluateQuantities(
    req.scope,
    company_id,
    data[0]?.items ?? [],
  );
  res.json({ minimum, quantities });
}

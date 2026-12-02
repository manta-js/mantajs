import type {
  MedusaRequest,
  MedusaResponse,
  MedusaNextFunction,
} from "@medusajs/framework/http";
import {
  requireCompany,
  requireCart,
  selectCompanyCarts,
  pagination,
} from "@mantajs/core/workflows";
import { assertPrivateCart, privateCartFilters } from "./access";

const actor = (req: MedusaRequest) =>
  (req as any).auth_context?.actor_id as string | undefined;

export async function listPrivateCarts(
  req: MedusaRequest,
  res: MedusaResponse,
) {
  const customerId = actor(req);
  await requireCompany(req.scope, req.params.company_id, customerId);
  const contexts = await req.scope
    .resolve<any>("b2b_core")
    .listCartContexts(
      { company_id: req.params.company_id, ...privateCartFilters(customerId!) },
      { take: null, select: ["cart_id"] },
    );
  const result = contexts.length
    ? await selectCompanyCarts(req.scope, req.params.company_id, req.query, {
        id: contexts.map((row: any) => row.cart_id),
      })
    : { carts: [], count: 0, ...pagination(req.query) };
  return res.json(result);
}

/** Apply before every existing Core detail, update, line, promotion, shipping, payment and completion route. */
export async function guardPrivateCart(
  req: MedusaRequest,
  _res: MedusaResponse,
  next: MedusaNextFunction,
) {
  const customerId = actor(req);
  await requireCart(
    req.scope,
    req.params.company_id,
    req.params.cart_id,
    customerId,
  );
  const [context] = await req.scope.resolve<any>("b2b_core").listCartContexts({
    company_id: req.params.company_id,
    cart_id: req.params.cart_id,
  });
  assertPrivateCart(context, customerId);
  return next();
}

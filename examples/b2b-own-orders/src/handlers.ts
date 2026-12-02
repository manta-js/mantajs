import type {
  MedusaRequest,
  MedusaResponse,
  MedusaNextFunction,
} from "@medusajs/framework/http";
import {
  requireCompany,
  requireCompanyOrder,
  readCompanyOrder,
  selectCompanyOrders,
  pagination,
} from "@mantajs/core/workflows";
import {
  assertOwnOrder,
  ownOrderContextFilters,
  ownOrderQuery,
} from "./access";
const actor = (req: MedusaRequest) =>
  (req as any).auth_context?.actor_id as string | undefined;

export async function listOwnOrders(req: MedusaRequest, res: MedusaResponse) {
  const customerId = actor(req);
  await requireCompany(req.scope, req.params.company_id, customerId);
  const contexts = await req.scope
    .resolve<any>("b2b_core")
    .listOrderContexts(
      ownOrderContextFilters(req.params.company_id, customerId!),
      { take: null, select: ["order_id"] },
    );
  const selection = ownOrderQuery(req.query);
  const result = contexts.length
    ? await selectCompanyOrders(
        req.scope,
        req.params.company_id,
        selection,
        undefined,
        { id: contexts.map((row: any) => row.order_id) },
      )
    : { orders: [], count: 0, ...pagination(selection) };
  return res.json(result);
}
export async function guardOwnOrder(
  req: MedusaRequest,
  _res: MedusaResponse,
  next: MedusaNextFunction,
) {
  const customerId = actor(req);
  await requireCompany(req.scope, req.params.company_id, customerId);
  const context = await requireCompanyOrder(
    req.scope,
    req.params.company_id,
    req.params.order_id,
    customerId,
  );
  assertOwnOrder(context, customerId);
  return next();
}
export async function getOwnOrder(req: MedusaRequest, res: MedusaResponse) {
  await guardOwnOrder(req, res, () => undefined);
  return res.json({
    order: await readCompanyOrder(
      req.scope,
      req.params.company_id,
      req.params.order_id,
      actor(req),
    ),
  });
}

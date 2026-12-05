import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { z } from "@medusajs/framework/zod";
import {
  validateOrderCompany,
  getOrderSchedule,
  reconcileOrderSchedule,
  createInstallmentPaymentRequest,
  authorizeInstallmentPayment,
  recordManualPayment,
  recordScheduleEvent,
  refundSchedulePayment,
  cancelOrderSchedule,
  cancelScheduleRequest,
} from "./order-schedule";
import { parseInput } from "./schedule";
const key = z
  .string()
  .trim()
  .min(1)
  .max(120)
  .regex(/^[a-zA-Z0-9_:.-]+$/);
const amount = z.union([
  z.number().positive(),
  z.string().regex(/^\d+(\.\d+)?$/),
]);
const actor = (req: MedusaRequest) =>
  (req as any).auth_context?.actor_id as string;
export async function storeSchedule(req: MedusaRequest, res: MedusaResponse) {
  await validateOrderCompany(
    req.scope,
    req.params.company_id,
    req.params.order_id,
    actor(req),
  );
  return res.json(await getOrderSchedule(req.scope, req.params.order_id));
}
export async function storePaymentRequest(
  req: MedusaRequest,
  res: MedusaResponse,
) {
  const data = parseInput(
    z
      .object({
        amount: amount.optional(),
        idempotency_key: key,
        data: z.record(z.string(), z.unknown()).optional(),
      })
      .strict(),
    req.body,
  );
  const result = await createInstallmentPaymentRequest(req.scope, {
    ...(req.params as any),
    actor_id: actor(req),
    ...data,
  });
  return res.json({
    request: { id: result.request.id, status: result.request.status },
    amount: result.amount,
    collection: result.collection,
    session: result.session,
  });
}
export async function storeAuthorize(req: MedusaRequest, res: MedusaResponse) {
  parseInput(z.object({}).strict(), req.body);
  return res.json(
    await authorizeInstallmentPayment(req.scope, {
      company_id: req.params.company_id,
      order_id: req.params.order_id,
      request_id: req.params.request_id,
      actor_id: actor(req),
    }),
  );
}
export async function adminSchedule(req: MedusaRequest, res: MedusaResponse) {
  await validateOrderCompany(
    req.scope,
    req.params.company_id,
    req.params.order_id,
  );
  return res.json(await getOrderSchedule(req.scope, req.params.order_id));
}
export async function adminManualPayment(
  req: MedusaRequest,
  res: MedusaResponse,
) {
  const data = parseInput(
    z
      .object({
        amount,
        idempotency_key: key,
        reference: z.string().trim().min(1).max(500),
      })
      .strict(),
    req.body,
  );
  return res.json(
    await recordManualPayment(req.scope, {
      ...(req.params as any),
      ...data,
      actor_id: actor(req),
    }),
  );
}
export async function adminEvent(req: MedusaRequest, res: MedusaResponse) {
  const data = parseInput(
    z
      .object({
        event: z.enum(["invoice", "shipment"]),
        at: z.string().datetime({ offset: true }),
        idempotency_key: key,
      })
      .strict(),
    req.body,
  );
  return res.json(
    await recordScheduleEvent(req.scope, {
      ...(req.params as any),
      ...data,
      actor_id: actor(req),
    }),
  );
}
export async function adminReconcile(req: MedusaRequest, res: MedusaResponse) {
  await validateOrderCompany(
    req.scope,
    req.params.company_id,
    req.params.order_id,
  );
  return res.json(await reconcileOrderSchedule(req.scope, req.params.order_id));
}
export async function adminRefund(req: MedusaRequest, res: MedusaResponse) {
  const data = parseInput(
    z
      .object({
        payment_id: z.string().min(1),
        amount: z.number().positive(),
        idempotency_key: key,
      })
      .strict(),
    req.body,
  );
  return res.json(
    await refundSchedulePayment(req.scope, {
      ...(req.params as any),
      ...data,
      actor_id: actor(req),
    }),
  );
}
export async function adminCancel(req: MedusaRequest, res: MedusaResponse) {
  return res.json(
    await cancelOrderSchedule(
      req.scope,
      req.params.company_id,
      req.params.order_id,
    ),
  );
}
export async function adminCancelRequest(
  req: MedusaRequest,
  res: MedusaResponse,
) {
  return res.json(
    await cancelScheduleRequest(
      req.scope,
      req.params.company_id,
      req.params.order_id,
      req.params.request_id,
    ),
  );
}

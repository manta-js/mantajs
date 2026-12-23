import { invalid } from "../../../../validation";
import { requirePurchasableCart } from "@mantajs/core/lib/cart-hold";
import { activePaymentAttempt } from "@mantajs/core/lib/company-payment-authorization";
import type {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http";
import { MedusaError } from "@medusajs/framework/utils";
import {
  approvalService,
  customerActor,
  withApprovalCartLocks,
} from "../../../../helpers";
import { updateApprovalsWorkflow } from "../../../../../workflows";
export async function POST(
  req: AuthenticatedMedusaRequest<{
    rejection_reason?: string;
    status: "approved" | "rejected" | "invalidated";
  }>,
  res: MedusaResponse,
) {
  const actor = await customerActor(req);
  if (!["approved", "rejected", "invalidated"].includes(req.body?.status))
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      "Approval decision required",
    );
  if (req.body.status !== "invalidated" && actor.role !== "admin")
    throw new MedusaError(
      MedusaError.Types.FORBIDDEN,
      "Company admin required",
    );
  if (
    Object.keys(req.body).some(
      (k) => !["status", "rejection_reason"].includes(k),
    )
  )
    invalid("Unexpected approval decision field");
  const reason = req.body.rejection_reason;
  if (
    reason !== undefined &&
    (req.body.status !== "rejected" ||
      typeof reason !== "string" ||
      reason.length > 1000)
  )
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      "Rejection reasons must be text of at most 1000 characters",
    );
  const service = approvalService(req.scope);
  const [record] = await service.listApprovals(
    { id: req.params.id, company_id: actor.company_id },
    { take: 1 },
  );
  if (!record)
    throw new MedusaError(MedusaError.Types.NOT_FOUND, "Approval missing");
  if (req.body.status === "invalidated") {
    await withApprovalCartLocks(req.scope, record.cart_id, async () => {
      res.json({
        approval: await service.invalidateApproval({ id: record.id, actor }),
      });
    });
    return;
  }
  const { result } = await updateApprovalsWorkflow(req.scope).run({
    input: {
      id: record.id,
      actor,
      status: req.body.status,
      ...(reason?.trim() ? { rejection_reason: reason.trim() } : {}),
    },
  });
  res.json({ approval: result });
}
import { present } from "../../../../presentation";
export async function GET(
  req: AuthenticatedMedusaRequest,
  res: MedusaResponse,
) {
  const actor = await customerActor(req);
  const [record] = await approvalService(req.scope).listApprovals(
    {
      id: req.params.id,
      company_id: actor.company_id,
      ...(actor.role === "member" ? { buyer_id: actor.buyer_id } : {}),
    },
    { take: 1 },
  );
  if (!record)
    throw new MedusaError(MedusaError.Types.NOT_FOUND, "Approval missing");
  res.setHeader("Cache-Control", "private, no-store");
  const approval = present(record);
  let can_edit = false;
  if (
    approval.cart_id &&
    ["rejected", "invalidated"].includes(approval.status) &&
    actor.buyer_id === approval.buyer_id &&
    actor.customer_id === approval.customer_id &&
    !approval.consumed_order_id &&
    !approval.reservation_id
  ) {
    const [latest] = await approvalService(req.scope).listApprovals(
      { company_id: actor.company_id, cart_id: approval.cart_id },
      { take: 1, order: { created_at: "DESC", id: "DESC" } },
    );
    if (latest?.id === approval.id) {
      try {
        const cart = await requirePurchasableCart(
          req.scope,
          actor.company_id,
          approval.cart_id,
          actor.customer_id,
        );
        can_edit =
          !cart.completed_at &&
          !(await activePaymentAttempt(req.scope, cart.id));
      } catch (e) {
        if (!(e instanceof MedusaError)) throw e;
      }
    }
  }
  res.json({ approval: { ...approval, can_edit } });
}

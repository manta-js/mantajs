import type {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http";
import { MedusaError } from "@medusajs/framework/utils";
import {
  approvalService,
  customerActor,
  requestCandidate,
  requestDraftCandidate,
  withApprovalCartLocks,
} from "../../../helpers";
import { page, invalid, identifier } from "../../../validation";
import { present } from "../../../presentation";
import { createApprovalsWorkflow } from "../../../../workflows";
export async function GET(
  req: AuthenticatedMedusaRequest,
  res: MedusaResponse,
) {
  const actor = await customerActor(req);
  const { skip, take } = page(req);
  const buyer = actor.role === "admin" ? req.query.buyer_id : actor.buyer_id;
  const status = req.query.status;
  if (
    status !== undefined &&
    status !== "pending" &&
    status !== "approved" &&
    status !== "rejected" &&
    status !== "invalidated"
  )
    invalid("Unknown approval status");
  const [rows, count] = await approvalService(req.scope).listAndCountApprovals(
    {
      company_id: actor.company_id,
      ...(buyer ? { buyer_id: identifier(buyer) } : {}),
      ...(status ? { status } : {}),
    },
    { skip, take, order: { created_at: "DESC", id: "DESC" } },
  );
  res.setHeader("Cache-Control", "private, no-store");
  res.json({ approvals: rows.map(present), count, offset: skip, limit: take });
}
type Input = {
  cart_id?: string;
  resource_reference?: { type: string; id: string };
  expected_revision?: number;
};
export async function POST(
  req: AuthenticatedMedusaRequest<Input>,
  res: MedusaResponse,
) {
  const actor = await customerActor(req);
  if (actor.role !== "member")
    throw new MedusaError(
      MedusaError.Types.FORBIDDEN,
      "Only members request approval",
    );
  const ref = req.body?.resource_reference;
  if (ref && (ref.type !== "draft_order" || req.body.cart_id !== undefined))
    invalid("Select a single purchase");
  const id = identifier(ref ? ref.id : req.body?.cart_id);
  return withApprovalCartLocks(req.scope, id, async () => {
    const candidate = ref
      ? await requestDraftCandidate(req, id)
      : await requestCandidate(req, id);
    if (
      ref &&
      (!Number.isSafeInteger(req.body.expected_revision) ||
        candidate.snapshot.revision !== req.body.expected_revision)
    )
      invalid("Refresh and review the current revision");
    if (
      candidate.buyer_id !== actor.buyer_id ||
      candidate.company_id !== actor.company_id ||
      candidate.executor
    )
      invalid("Review the current purchase");
    const { result } = await createApprovalsWorkflow(req.scope).run({
      input: candidate,
    });
    res.status(201).json({ approval: present({ data: result }) });
  });
}

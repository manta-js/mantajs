import type {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http";
import {
  approvalService,
  requestCandidate,
  requestDraftCandidate,
} from "./helpers";
import { resolveApprovalActor } from "../extensions";
import { isCheckoutBuyer, periodOf, amount, decimal } from "../lib/flow";
import { resource } from "./presentation";
import { identifier, invalid } from "./validation";

export function status(draft: boolean) {
  return async function (req: AuthenticatedMedusaRequest, res: MedusaResponse) {
    const id = identifier(req.params.id);
    const candidate = await (draft ? requestDraftCandidate : requestCandidate)(
      req,
      id,
    );
    const { company_id, buyer_id, role, currency_code } = candidate;
    const service = approvalService(req.scope);
    const period = periodOf(new Date());
    const [policies, budgets, active] = await Promise.all([
      service.listApprovalPolicies({ company_id, buyer_id }, { take: 1 }),
      service.listApprovalBudgets(
        { company_id, buyer_id, currency_code, period },
        { take: 1 },
      ),
      service.activeForResource(id),
    ]);
    if (active && active.company_id !== company_id)
      invalid("Purchase unavailable");
    const policy = policies[0];
    const mode = role === "admin" ? "unlimited" : (policy?.mode ?? "unlimited");
    const mismatch =
      mode !== "unlimited" && policy?.currency_code !== currency_code;
    const limit =
      mode === "unlimited" ? null : mismatch ? "0" : String(policy.limit);
    const committed = String(budgets[0]?.committed ?? 0),
      reserved = String(budgets[0]?.reserved ?? 0);
    const rest = amount(limit ?? "0") - amount(committed) - amount(reserved);
    const remaining =
      mode === "monthly" ? decimal(rest > 0n ? rest : 0n) : null;
    let can_place = false;
    if (!active) can_place = await service.canPlace(candidate);
    else if (
      active.status === "approved" &&
      isCheckoutBuyer(active, candidate)
    ) {
      const requester = await resolveApprovalActor(
        req.scope,
        company_id,
        active.customer_id,
      );
      if (requester.role === "member" && requester.buyer_id === active.buyer_id)
        can_place = await service.canPlace({
          ...candidate,
          ...requester,
          executor: candidate,
          approval_id: active.id,
        });
    }
    const request = active
      ? { id: active.id, buyer_id: active.buyer_id, status: active.status }
      : null;
    res.setHeader("Cache-Control", "private, no-store");
    res.json({
      ...resource(id, candidate.snapshot),
      role,
      buyer_id,
      mode,
      limit,
      remaining,
      period,
      committed,
      reserved,
      currency_code,
      amount: candidate.amount,
      request,
      can_place,
      approval_required: role === "member" && !can_place,
      ...(role === "member" && active && active.buyer_id !== buyer_id
        ? { blocked_reason: "another_requester" }
        : {}),
    });
  };
}

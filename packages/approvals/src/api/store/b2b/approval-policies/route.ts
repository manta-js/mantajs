import { amount, decimal } from "../../../../lib/flow";
import type {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http";
import { MedusaError } from "@medusajs/framework/utils";
import { approvalService, customerActor } from "../../../helpers";
import { page, invalid, identifier } from "../../../validation";
export async function GET(
  req: AuthenticatedMedusaRequest,
  res: MedusaResponse,
) {
  const actor = await customerActor(req);
  const service = approvalService(req.scope);
  const buyer = actor.role === "admin" ? req.query.buyer_id : actor.buyer_id;
  const { skip, take } = page(req);
  const [policies, count] = await service.listAndCountApprovalPolicies(
    {
      company_id: actor.company_id,
      ...(buyer ? { buyer_id: identifier(buyer) } : {}),
    },
    { skip, take, order: { id: "ASC" } },
  );
  const spending =
    actor.role === "admin" ? await service.spending({ actor }) : undefined;
  res.setHeader("Cache-Control", "private, no-store");
  res.json({
    policies: policies.map((policy) => ({
      ...policy,
      limit: String(policy.limit),
    })),
    count,
    offset: skip,
    limit: take,
    spending: spending && {
      ...spending,
      budgets: spending.budgets.map((b) => ({
        ...b,
        committed: decimal(amount(b.committed)),
        reserved: decimal(amount(b.reserved)),
      })),
    },
  });
}
type Input = {
  buyer_id: string;
  currency_code: string;
  limit: string;
  mode: "unlimited" | "always" | "per_order" | "monthly";
};
export async function POST(
  req: AuthenticatedMedusaRequest<Input>,
  res: MedusaResponse,
) {
  const actor = await customerActor(req);
  if (actor.role !== "admin")
    throw new MedusaError(
      MedusaError.Types.FORBIDDEN,
      "Company admin required",
    );
  const { buyer_id, currency_code, mode } = req.body ?? {};
  identifier(buyer_id);
  if (
    typeof currency_code !== "string" ||
    !/^[a-z]{3}$/.test(currency_code) ||
    !["unlimited", "always", "per_order", "monthly"].includes(mode)
  )
    invalid("Choose a purchase rule and currency");
  const limit =
    mode === "always" || mode === "unlimited" ? "0" : req.body.limit;
  if (
    typeof limit !== "string" ||
    !/^(0|[1-9][0-9]{0,27})(\.[0-9]{1,12})?$/.test(limit) ||
    (!/[1-9]/.test(limit) && ["monthly", "per_order"].includes(mode))
  )
    invalid("Enter a positive amount");
  const core = req.scope.resolve("b2b_core") as {
    listBuyers: (
      filter: Record<string, unknown>,
      config?: Record<string, unknown>,
    ) => Promise<{ role: string }[]>;
  };
  const [target] = await core.listBuyers(
    { id: buyer_id, company_id: actor.company_id, active: true },
    { take: 1 },
  );
  if (target?.role !== "member")
    throw new MedusaError(
      MedusaError.Types.FORBIDDEN,
      "Select an active member of this company",
    );
  const policy = {
    company_id: actor.company_id,
    buyer_id,
    currency_code,
    mode,
    limit,
  };
  await approvalService(req.scope).setPolicy(policy);
  res.json(policy);
}

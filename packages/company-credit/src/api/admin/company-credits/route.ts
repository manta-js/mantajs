import type { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { normalizeCurrency, parseOpenAccountInput, parsePagination } from "../../../lib/validation";
import { openCompanyCreditAccountWorkflow } from "../../../workflows";
import { creditService } from "../../../workflows/steps";
import { actorId, withReserved } from "../../helpers";
import { assertCompanyCreditAdminAccess } from "../../../lib/admin-policy";

export const GET = async (req: AuthenticatedMedusaRequest, res: MedusaResponse) => {
  await assertCompanyCreditAdminAccess(req, res, "read");
  const query = req.query as Record<string, unknown>;
  const { limit, offset } = parsePagination(query);
  const filters: Record<string, string> = {};
  if (typeof query.company_id === "string" && query.company_id) filters.company_id = query.company_id;
  if (query.currency_code !== undefined) filters.currency_code = normalizeCurrency(query.currency_code);
  const [accounts, count] = await creditService(req.scope).listAndCountCompanyCreditAccounts(filters, {
    take: limit,
    skip: offset,
    order: { created_at: "DESC" },
  });
  res.json({ company_credit_accounts: await withReserved(req, accounts), count, limit, offset });
};

export const POST = async (req: AuthenticatedMedusaRequest, res: MedusaResponse) => {
  await assertCompanyCreditAdminAccess(req, res, "create");
  const input = parseOpenAccountInput(req.body);
  const { result } = await openCompanyCreditAccountWorkflow(req.scope).run({
    input: { ...input, created_by: actorId(req) },
  });
  res.status(201).json({ company_credit_account: result });
};

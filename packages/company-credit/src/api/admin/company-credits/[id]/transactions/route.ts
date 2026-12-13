import type { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { parseManualTransactionInput, parsePagination } from "../../../../../lib/validation";
import { recordCompanyCreditTransactionWorkflow } from "../../../../../workflows";
import { creditService } from "../../../../../workflows/steps";
import { actorId, retrieveAccount } from "../../../../helpers";
import { assertCompanyCreditAdminAccess } from "../../../../../lib/admin-policy";

export const GET = async (req: AuthenticatedMedusaRequest, res: MedusaResponse) => {
  await assertCompanyCreditAdminAccess(req, res, "read");
  const { limit, offset } = parsePagination(req.query as Record<string, unknown>);
  await retrieveAccount(req, req.params.id);
  const [transactions, count] = await creditService(req.scope).listAndCountCompanyCreditTransactions(
    { account_id: req.params.id },
    { take: limit, skip: offset, order: { created_at: "DESC" } },
  );
  res.json({ company_credit_transactions: transactions, count, limit, offset });
};

/** Manual credit/debit only; `expected_balance` and `idempotency_key` are required. */
export const POST = async (req: AuthenticatedMedusaRequest, res: MedusaResponse) => {
  await assertCompanyCreditAdminAccess(req, res, "update");
  const input = parseManualTransactionInput(req.body);
  await retrieveAccount(req, req.params.id);
  const { result } = await recordCompanyCreditTransactionWorkflow(req.scope).run({
    input: { ...input, account_id: req.params.id, created_by: actorId(req) },
  });
  res.status(result.replayed ? 200 : 201).json({
    company_credit_transactions: result.transactions,
    balance: result.balance,
    replayed: result.replayed,
  });
};

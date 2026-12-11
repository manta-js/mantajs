import type { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { MedusaError } from "@medusajs/framework/utils";
import { requireCompany } from "@mantajs/core/lib/context";
import { creditService } from "../../../../../../../../workflows/steps";
import { parsePagination } from "../../../../../../../../lib/validation";
import { customerId } from "../../../../../../../helpers";

/**
 * An active Buyer reads movements of an account of this Company.
 * Internal receipts, request hashes and administrator IDs stay server side.
 */
export const GET = async (req: AuthenticatedMedusaRequest, res: MedusaResponse) => {
  const customer = customerId(req);
  const { company_id, account_id } = req.params;
  await requireCompany(req.scope, company_id, customer);
  const service = creditService(req.scope);
  const [account] = await service.listCompanyCreditAccounts({ id: account_id }, { take: 1 });
  if (!account || account.company_id !== company_id)
    throw new MedusaError(MedusaError.Types.NOT_FOUND, "Company credit account not found");
  const { limit, offset } = parsePagination(req.query as Record<string, unknown>);
  const [transactions, count] = await service.listAndCountCompanyCreditTransactions(
    { account_id: account.id },
    { take: limit, skip: offset, order: { created_at: "DESC" } },
  );
  res.json({
    company_credit_transactions: transactions.map(({ id, type, amount, description, reference_id, reference_type, created_at }) => ({
      id, type, amount, description, reference_id, reference_type, created_at,
    })),
    count,
    limit,
    offset,
  });
};

import type { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { requireCompany } from "@mantajs/core/lib/context";
import { creditService } from "../../../../../../workflows/steps";
import { customerId, withReserved } from "../../../../../helpers";

/** Active buyers read their company's balances (one account per currency). */
export const GET = async (req: AuthenticatedMedusaRequest, res: MedusaResponse) => {
  const companyId = req.params.company_id;
  await requireCompany(req.scope, companyId, customerId(req));
  const accounts = await creditService(req.scope).listCompanyCreditAccounts(
    { company_id: companyId },
    { take: null, order: { currency_code: "ASC" } },
  );
  const rows = await withReserved(req, accounts);
  res.json({
    enabled: await creditService(req.scope).isFeatureEnabled(),
    history_available: true,
    company_credit_accounts: rows.map((account) => ({
      id: account.id,
      company_id: account.company_id,
      currency_code: account.currency_code,
      available: account.balance,
      reserved: account.reserved,
    })),
  });
};

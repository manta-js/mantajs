import type { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { parseAccountUpdateInput } from "../../../../lib/validation";
import { updateCompanyCreditAccountWorkflow } from "../../../../workflows";
import { retrieveAccount, withReserved } from "../../../helpers";
import { assertCompanyCreditAdminAccess } from "../../../../lib/admin-policy";

export const GET = async (req: AuthenticatedMedusaRequest, res: MedusaResponse) => {
  await assertCompanyCreditAdminAccess(req, res, "read");
  const [account] = await withReserved(req, [await retrieveAccount(req, req.params.id)]);
  res.json({ company_credit_account: account });
};

/** Metadata only: Company and currency are immutable. */
export const POST = async (req: AuthenticatedMedusaRequest, res: MedusaResponse) => {
  await assertCompanyCreditAdminAccess(req, res, "update");
  const input = parseAccountUpdateInput(req.body);
  await retrieveAccount(req, req.params.id);
  const { result } = await updateCompanyCreditAccountWorkflow(req.scope).run({
    input: { ...input, id: req.params.id },
  });
  const [account] = await withReserved(req, [result as { id: string }]);
  res.json({ company_credit_account: account });
};

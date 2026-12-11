import type { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { requireCart } from "@mantajs/core/lib/context";
import { quoteCartCredit } from "../../../../../../../../lib/cart-credit";
import { parseSelectionInput } from "../../../../../../../../lib/validation";
import { removeCompanyCartCreditWorkflow, selectCompanyCartCreditWorkflow } from "../../../../../../../../workflows";
import { findAccount, readCartCredit } from "../../../../../../../../workflows/steps";
import { customerId } from "../../../../../../../helpers";

const identity = async (req: AuthenticatedMedusaRequest) => {
  const customer_id = customerId(req);
  const { company_id, cart_id } = req.params;
  // Active buyer, company binding and currency, rechecked on every call.
  await requireCart(req.scope, company_id, cart_id, customer_id);
  return { company_id, cart_id, customer_id };
};

/** Estimate only: nothing is held or debited. */
export const GET = async (req: AuthenticatedMedusaRequest, res: MedusaResponse) => {
  const { company_id, cart_id } = await identity(req);
  const cart = await readCartCredit(req.scope, cart_id);
  const account = await findAccount(req.scope, company_id, cart.currency_code);
  res.json({
    company_credit: account
      ? { account_id: account.id, currency_code: cart.currency_code, ...quoteCartCredit({ available: account.balance, cart }) }
      : null,
  });
};

/** Explicit selection: replaces this plugin's credit line; nothing is held before checkout. */
export const POST = async (req: AuthenticatedMedusaRequest, res: MedusaResponse) => {
  const { amount } = parseSelectionInput(req.body);
  const input = await identity(req);
  const { result } = await selectCompanyCartCreditWorkflow(req.scope).run({ input: { ...input, amount } });
  res.json({ company_credit: result });
};

/** Explicit removal of this plugin's line; foreign credit lines are kept. */
export const DELETE = async (req: AuthenticatedMedusaRequest, res: MedusaResponse) => {
  const input = await identity(req);
  const { result } = await removeCompanyCartCreditWorkflow(req.scope).run({ input });
  res.json({ company_credit: result });
};

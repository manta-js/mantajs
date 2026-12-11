import type { AuthenticatedMedusaRequest } from "@medusajs/framework/http";
import { MedusaError } from "@medusajs/framework/utils";
import { creditService } from "../workflows/steps";

export const actorId = (req: AuthenticatedMedusaRequest) => {
  const id = req.auth_context?.actor_id;
  if (!id) throw new MedusaError(MedusaError.Types.UNAUTHORIZED, "Authentication required");
  return id;
};

/** Store handlers serve customers only, whatever the upstream middleware. */
export const customerId = (req: AuthenticatedMedusaRequest) => {
  const id = req.auth_context?.actor_id;
  if (req.auth_context?.actor_type !== "customer" || !id)
    throw new MedusaError(MedusaError.Types.UNAUTHORIZED, "Customer authentication required");
  return id;
};

/** Available balance plus the amount currently held by open carts. */
export const withReserved = async <T extends { id: string }>(req: AuthenticatedMedusaRequest, accounts: T[]) => {
  const held = await creditService(req.scope).heldAmounts(accounts.map((account) => account.id));
  return accounts.map((account) => ({ ...account, reserved: held.get(account.id) ?? 0 }));
};

export const retrieveAccount = async (req: AuthenticatedMedusaRequest, id: string) => {
  const [account] = await creditService(req.scope).listCompanyCreditAccounts({ id }, { take: 1 });
  if (!account) throw new MedusaError(MedusaError.Types.NOT_FOUND, `Company credit account ${id} was not found`);
  return account;
};

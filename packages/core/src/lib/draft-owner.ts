import { asValue } from "@medusajs/framework/awilix";
import type { MedusaContainer } from "@medusajs/framework/types";
import {
  ContainerRegistrationKeys,
  MedusaError,
} from "@medusajs/framework/utils";

type Management = {
  sharing_enabled?: boolean;
  bound?: boolean;
  locked?: boolean;
  path?: string;
};
type Transfer = {
  id: string;
  actor_type: string;
  actor_id?: string | null;
  created_at: Date | string;
};
type DraftCapabilities = Record<string, boolean> & { enabled: boolean; canInitiate: boolean };
export interface DraftOwner {
  id: string;
  policy: string;
  capabilities(
    scope: MedusaContainer,
  ): DraftCapabilities | Promise<DraftCapabilities>;
  management(
    scope: MedusaContainer,
    draft: string,
    company: string,
  ): Promise<Management | undefined>;
  verify(
    scope: MedusaContainer,
    company: string,
    draft: string,
    actor: string,
    snapshot: Record<string, unknown>,
  ): Promise<boolean>;
  transfer(
    scope: MedusaContainer,
    company: string,
    cart: string,
  ): Promise<Transfer | null>;
}
const key = "b2b_draft_owner";
export function registerDraftOwner(scope: MedusaContainer, owner: DraftOwner) {
  if (scope.hasRegistration(key) || !/^[a-z][a-z0-9_]*$/.test(owner.id))
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      "Duplicate or invalid draft owner",
    );
  scope.register({ [key]: asValue(owner) });
}
export function draftOwner(scope: MedusaContainer) {
  return scope.hasRegistration?.(key)
    ? scope.resolve<DraftOwner>(key)
    : undefined;
}
export async function delegation(scope: MedusaContainer, draft: string) {
  const { rows } = await scope
    .resolve(ContainerRegistrationKeys.PG_CONNECTION)
    .raw(
      "select owner, reference from b2b_draft_delegation where draft_order_id = ?",
      [draft],
    );
  return rows[0] as { owner: string; reference: string } | undefined;
}

import { draftOwner, delegation } from "./draft-owner";
import type { MedusaRequest } from "@medusajs/framework/http";
import type { MedusaContainer } from "@medusajs/framework/types";
import { MedusaError } from "@medusajs/framework/utils";
import { asValue } from "@medusajs/framework/awilix";
/** App-scoped optional policies; Core never imports a consumer's module. */
export const DRAFT_OPERATION_POLICIES = "b2b_draft_operation_policies";
export type DraftOperationInput = Readonly<{
  order_id: string;
  method: string;
  path: string;
  actor_id: string | null;
}>;
export type DraftOperationPolicy = {
  id: string;
  run<T>(
    input: DraftOperationInput,
    context: { container: MedusaContainer },
    next: () => Promise<T>,
  ): Promise<T>;
};
export function registerDraftOperationPolicy(
  container: MedusaContainer,
  policy: DraftOperationPolicy,
) {
  if (!/^[a-z0-9][a-z0-9_.-]*$/.test(policy.id))
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      "Invalid draft operation policy id",
    );
  if (!container.hasRegistration(DRAFT_OPERATION_POLICIES))
    container.register({
      [DRAFT_OPERATION_POLICIES]: asValue(
        new Map<string, DraftOperationPolicy>(),
      ),
    });
  const policies = container.resolve<Map<string, DraftOperationPolicy>>(
    DRAFT_OPERATION_POLICIES,
  );
  if (policies.has(policy.id))
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      `Draft operation policy ${policy.id} is already registered`,
    );
  policies.set(policy.id, policy);
}
export async function withDraftOperationPolicies<T>(
  req: MedusaRequest,
  job: () => Promise<T>,
): Promise<T> {
  if (req.method !== "GET" && req.params.id) {
    const link = await delegation(req.scope, req.params.id);
    if (link) {
      const owner = draftOwner(req.scope);
      if (
        !owner ||
        owner.id !== link.owner ||
        !req.scope.hasRegistration(DRAFT_OPERATION_POLICIES) ||
        !req.scope
          .resolve<Map<string, DraftOperationPolicy>>(DRAFT_OPERATION_POLICIES)
          .has(owner.policy)
      )
        throw new MedusaError(
          MedusaError.Types.NOT_ALLOWED,
          "Draft owner unavailable",
        );
    }
  }
  if (!req.scope.hasRegistration(DRAFT_OPERATION_POLICIES)) return job();
  const policies = [
    ...req.scope
      .resolve<Map<string, DraftOperationPolicy>>(DRAFT_OPERATION_POLICIES)
      .values(),
  ].sort((a, b) => a.id.localeCompare(b.id));
  const input = Object.freeze({
    order_id: req.params.id,
    method: req.method,
    path: req.originalUrl?.split("?")[0] ?? "",
    actor_id: (req as any).auth_context?.actor_id ?? null,
  });
  const dispatch = (index: number): Promise<T> => {
    const policy = policies[index];
    if (!policy) return job();
    let invoked = false;
    return policy.run(input, { container: req.scope }, () => {
      if (invoked)
        throw new MedusaError(
          MedusaError.Types.INVALID_DATA,
          "A draft policy may invoke its continuation only once",
        );
      invoked = true;
      return dispatch(index + 1);
    });
  };
  return dispatch(0);
}

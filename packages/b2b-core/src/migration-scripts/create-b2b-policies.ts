import type { ExecArgs, IRbacModuleService } from "@medusajs/framework/types";
import { buildPolicies, Modules } from "@medusajs/framework/utils";
import { createRbacPoliciesWorkflow } from "@medusajs/medusa/core-flows";
import "../types/rbac";

/** Optional RBAC is installed separately. If enabled after this migration has
 * already been recorded, run this same idempotent script with medusa exec.
 * Policies are created without granting them to any role.
 */
export default async function createB2bPolicies({ container }: ExecArgs) {
  if (!container.hasRegistration(Modules.RBAC)) return;
  const service = container.resolve<IRbacModuleService>(Modules.RBAC);
  const policies = buildPolicies({
    resource: ["b2b_company", "b2b_company_group"],
  });
  const existing = await service.listRbacPolicies(
    { key: policies.map((policy) => policy.key) },
    { take: policies.length, select: ["key"] },
  );
  const keys = new Set(existing.map((policy) => policy.key));
  const missing = policies.filter((policy) => !keys.has(policy.key));
  if (missing.length)
    await createRbacPoliciesWorkflow(container).run({
      input: { policies: missing },
    });
}

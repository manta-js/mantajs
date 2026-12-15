import type { MedusaContainer } from "@medusajs/framework/types";
import {
  ContainerRegistrationKeys,
  MedusaError,
} from "@medusajs/framework/utils";
type BankTransferAccess = {
  merchantSubmissionFilter?(): Record<string, unknown>;
  merchantScope: {
    submissionFilter(segment: "personal" | "company"): Record<string, unknown>;
    assertOrderScope(input: { order_id: string; segment: "personal" | "company" }): Promise<void>;
  };
  assertResourceAccess(input: {
    customer_id: string;
    resource_type: "cart" | "order";
    resource_id: string;
    company_id?: string;
  }): Promise<void>;
};
import { companyBankSubmissionFilter, bankSubmissionScopeFilter, assertBankOrderScope } from "@mantajs/core/lib/company-payment-list";
import { core, fail, requireCompany } from "@mantajs/core/lib/context";

/** Application adapter for the `bankTransferAccess` container contract.
 * Authority is the persisted Core attribution (CartContext / OrderContext),
 * revalidated against the current Company, active Buyer and revocation. A
 * resource without B2B attribution belongs to its native B2C owner. The
 * `company_id` hint only narrows: it never grants. */
export function createBankTransferAccess(
  scope: MedusaContainer,
): BankTransferAccess {
  return {
    merchantSubmissionFilter: () => companyBankSubmissionFilter(scope),
    merchantScope: {
      submissionFilter: segment => bankSubmissionScopeFilter(scope, segment),
      assertOrderScope: ({ order_id, segment }) => assertBankOrderScope(scope, order_id, segment),
    },
    async assertResourceAccess(input) {
      const customerId = input?.customer_id;
      if (typeof customerId !== "string" || !customerId)
        throw new MedusaError(
          MedusaError.Types.UNAUTHORIZED,
          "Customer authentication required",
        );
      const type = input.resource_type;
      if ((type !== "cart" && type !== "order") || !input.resource_id) fail();
      const svc = core(scope);
      const [binding] =
        type === "cart"
          ? await svc.listCartContexts({ cart_id: input.resource_id })
          : await svc.listOrderContexts({ order_id: input.resource_id });
      const resource = await nativeResource(scope, type, input.resource_id);
      if (!resource) fail();
      if (binding) {
        if (input.company_id && input.company_id !== binding.company_id) fail();
        await requireCompany(scope, binding.company_id, customerId);
        return;
      }
      if (resource.metadata?.b2b_context)
        fail("Business attribution is missing");
      if (input.company_id) fail();
      if (!resource.customer_id || resource.customer_id !== customerId) fail();
    },
  };
}

async function nativeResource(
  scope: MedusaContainer,
  entity: "cart" | "order",
  id: string,
) {
  const { data } = await scope.resolve(ContainerRegistrationKeys.QUERY).graph({
    entity,
    fields: ["id", "customer_id", "metadata"],
    filters: { id },
  });
  return (data?.[0] as any) ?? null;
}

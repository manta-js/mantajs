import type { MedusaContainer } from "@medusajs/framework/types";
import {
  ContainerRegistrationKeys,
  MedusaError,
} from "@medusajs/framework/utils";
type BankTransferAccess = {
  paymentProviderData: ReturnType<typeof createBankPaymentProviderData>;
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
import { core, fail, requireCompany, requireCart } from "@mantajs/core/lib/context";

/** Application adapter for the `bankTransferAccess` container contract.
 * Authority is the persisted Core attribution (CartContext / OrderContext),
 * revalidated against the current Company, active Buyer and revocation. A
 * resource without B2B attribution belongs to its native B2C owner. The
 * `company_id` hint only narrows: it never grants. */
export function createBankTransferAccess(
  scope: MedusaContainer,
): BankTransferAccess {
  return {
    paymentProviderData: createBankPaymentProviderData(scope),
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


/** Optional Company provider-data adapter. Bank remains an optional application
 * integration; Core has no import/dependency on the Bank package. */
export function createBankPaymentProviderData(scope: MedusaContainer) {
  return {
    async prepareProviderData(input: {
      provider_id: string; cart_id: string; payment_collection_id: string;
      customer_id: string; company_id: string; amount: string; currency_code: string;
    }): Promise<Record<string, unknown> | undefined> {
      if (!input.provider_id.startsWith("pp_bank-transfer_")) return undefined;
      const cart = await requireCart(scope, input.company_id, input.cart_id, input.customer_id);
      if (cart.currency_code !== input.currency_code || cart.payment_collection?.id !== input.payment_collection_id)
        throw new MedusaError(MedusaError.Types.CONFLICT, "Bank payment cart or collection changed");
      const service = scope.resolve<any>("bank_transfer");
      const intents = await service.listBankTransferIntents({cart_id: input.cart_id}, {take: 2});
      const prepared = await service.listBankTransferCheckouts({cart_id: input.cart_id, status: "prepared"}, {take: 2});
      if (intents.length !== 1 || prepared.length !== 1)
        throw new MedusaError(MedusaError.Types.CONFLICT, "Bank checkout intent is not uniquely prepared");
      const intent = intents[0], receipt = prepared[0];
      if (intent.cart_id !== cart.id || intent.customer_id !== cart.customer_id || receipt.intent_id !== intent.id ||
          receipt.cart_id !== cart.id || receipt.payment_selection?.provider_id !== input.provider_id ||
          receipt.payment_selection?.payment_collection_id !== input.payment_collection_id)
        throw new MedusaError(MedusaError.Types.CONFLICT, "Bank checkout intent does not match the authorized cart");
      const {bankSnapshotSchema} = require("@mantajs/bank-transfer/lib/bank-transfer");
      const {bankProviderData} = require("@mantajs/bank-transfer/lib/provider-data");
      const settings = bankSnapshotSchema.parse(intent.settings);
      return bankProviderData(scope, {resource_id: input.cart_id, amount: input.amount,
        currency_code: input.currency_code, settings});
    },
  };
}

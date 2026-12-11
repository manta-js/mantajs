import type { B2BExtensionContext } from "@mantajs/core/extensions";
import { assertCreditLifecycleRegistered, COMPANY_CREDIT_REFERENCE } from "../lib/cart-credit";
import type { MedusaContainer } from "@medusajs/framework/types";
import {
  checkoutAccountIdOf,
  checkoutIdFor,
  validatePrepareInput,
  type CheckoutAccount,
  type CheckoutCreditLine,
  type PrepareValidationInput,
} from "../lib/checkout-flow";
import type { CompanyCreditExtension } from "../lib/extension-types";
import { toNumber, type Amount } from "../lib/ledger";
import { creditService, readCartCredit } from "./steps";

export const COMPANY_CREDIT_EXTENSION_ID = "mantajs.company-credit";
export const COMPANY_CREDIT_FEATURE_KEY = "company-credit";

const accountOf = async (container: MedusaContainer, lines: readonly CheckoutCreditLine[]) => {
  const accountId = checkoutAccountIdOf(lines);
  if (!accountId) return null;
  const [account] = await creditService(container).listCompanyCreditAccounts({ id: accountId }, { take: 1 });
  return account
    ? ({ id: account.id, company_id: account.company_id, currency_code: account.currency_code } satisfies CheckoutAccount)
    : null;
};

const checkoutInput = async (container: MedusaContainer, input: PrepareValidationInput) =>
  validatePrepareInput(input, await accountOf(container, input.credit_lines));

/**
 * Read-only and fail-closed. Core's purchase input carries no credit lines,
 * so the cart is read; the hold is taken by `prepareCheckout`, never here.
 */
const validatePurchase: CompanyCreditExtension["validatePurchase"] = async (input, { container }) => {
  if (input.operation !== "cart.complete" || !input.cart_id) return;
  const cart = await readCartCredit(container, input.cart_id);
  const credit_lines = (cart.credit_lines ?? []).map((line) => ({
    id: line.id,
    reference: line.reference ?? null,
    reference_id: line.reference_id ?? null,
    amount: toNumber(line.amount as Amount),
  }));
  if (credit_lines.some(line => line.reference === COMPANY_CREDIT_REFERENCE))
    assertCreditLifecycleRegistered(container.resolve<{ extensions?: unknown }>("b2b_core").extensions);
  await checkoutInput(container, {
    company_id: input.company_id,
    currency_code: input.currency_code ?? cart.currency_code,
    cart_id: input.cart_id,
    total: input.total ?? toNumber(cart.total as Amount),
    credit_lines,
  });
};

const service = ({ container }: B2BExtensionContext) => creditService(container);

export const companyCreditExtension: CompanyCreditExtension = {
  id: COMPANY_CREDIT_EXTENSION_ID,
  feature: {
    key: COMPANY_CREDIT_FEATURE_KEY,
    label: "Company credit",
    isEnabled: (context) => service(context).isFeatureEnabled(),
    setEnabled: async (enabled, context) => {
      await service(context).setFeatureEnabled(enabled);
    },
  },
  validatePurchase,
  /**
   * Holds the plugin's own credit line once per Core idempotency key. No own
   * line: no receipt, so Core keeps the native payment path untouched.
   */
  prepareCheckout: async (input, context) => {
    const validated = await checkoutInput(context.container, input);
    if (!validated) return;
    const credit = service(context);
    return credit.prepareCheckout({
      checkout_id: checkoutIdFor(COMPANY_CREDIT_EXTENSION_ID, input.idempotency_key),
      ...validated,
      // The line already represents an explicit selection. Disabling the feature
      // blocks new selections, while existing lines still settle safely.
      allow_fresh: true,
    });
  },
  completeCheckout: async ({ receipt, order_id }, context) => {
    await service(context).completeCheckout({ receipt, order_id });
  },
  compensateCheckout: async ({ receipt }, context) => {
    await service(context).compensateCheckout({ receipt });
  },
};

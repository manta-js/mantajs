import { checkoutCreditOwnerMetadata } from "@mantajs/core/extensions";
import { COMPANY_CREDIT_EXTENSION_ID } from "./checkout-extension";
import { createWorkflow, transform, when, WorkflowResponse } from "@medusajs/framework/workflows-sdk";
import {
  acquireLockStep,
  createCartCreditLinesWorkflow,
  deleteCartCreditLinesWorkflow,
  refreshPaymentCollectionForCartWorkflow,
  releaseLockStep,
} from "@medusajs/medusa/core-flows";
import { COMPANY_CREDIT_REFERENCE } from "../lib/cart-credit";
import type {
  ManualTransactionInput,
  OpenAccountInput,
  UpdateAccountInput,
} from "../modules/company-credit/service";
import {
  assertCompanyExistsStep,
  manualTransactionStep,
  openAccountStep,
  prepareCreditRemovalStep,
  prepareCreditSelectionStep,
  updateAccountStep,
  type CartCreditIdentity,
} from "./steps";

export const openCompanyCreditAccountWorkflow = createWorkflow(
  "company-credit-open-account",
  (input: OpenAccountInput) => {
    assertCompanyExistsStep({ company_id: input.company_id, currency_code: input.currency_code });
    return new WorkflowResponse(openAccountStep(input));
  },
);

export const updateCompanyCreditAccountWorkflow = createWorkflow(
  "company-credit-update-account",
  (input: UpdateAccountInput) => new WorkflowResponse(updateAccountStep(input)),
);

export const recordCompanyCreditTransactionWorkflow = createWorkflow(
  "company-credit-manual-transaction",
  (input: ManualTransactionInput) => new WorkflowResponse(manualTransactionStep(input)),
);

/**
 * Buyer selects company credit for a cart. Estimate only: under the native cart
 * lock, Core guard, then swap only this plugin's credit line and refresh the
 * payment collection. Funds are held at checkout, by the Core extension saga.
 */
export const selectCompanyCartCreditWorkflow = createWorkflow(
  "company-credit-select-cart",
  (input: CartCreditIdentity & { amount?: number }) => {
    acquireLockStep({ key: input.cart_id, timeout: 2, ttl: 120 });
    const plan = prepareCreditSelectionStep(input);
    const removed = when("company-credit-select-has-old-lines", { plan }, ({ plan }) => plan.delete_line_ids.length > 0).then(
      () => deleteCartCreditLinesWorkflow.runAsStep({ input: transform({ plan }, ({ plan }) => ({ id: plan.delete_line_ids })) }),
    );
    const lines = createCartCreditLinesWorkflow.runAsStep({
      input: transform({ input, plan, removed }, ({ input, plan }) => [
        { cart_id: input.cart_id, amount: plan.amount, reference: COMPANY_CREDIT_REFERENCE, reference_id: plan.account_id, metadata: checkoutCreditOwnerMetadata(COMPANY_CREDIT_EXTENSION_ID) },
      ]),
    });
    const payment = refreshPaymentCollectionForCartWorkflow.runAsStep({
      input: transform({ input, lines }, ({ input }) => ({ cart_id: input.cart_id })),
    });
    releaseLockStep({ key: transform({ input, payment }, ({ input }) => input.cart_id) });
    return new WorkflowResponse(
      transform({ plan }, ({ plan }) => ({ account_id: plan.account_id, amount: plan.amount })),
    );
  },
);

/** Removes only this plugin's credit lines; nothing was held, so nothing is released. */
export const removeCompanyCartCreditWorkflow = createWorkflow(
  "company-credit-remove-cart",
  (input: CartCreditIdentity) => {
    acquireLockStep({ key: input.cart_id, timeout: 2, ttl: 120 });
    const plan = prepareCreditRemovalStep(input);
    const changed = when("company-credit-remove-has-lines", { plan }, ({ plan }) => plan.delete_line_ids.length > 0).then(
      () => {
        const removed = deleteCartCreditLinesWorkflow.runAsStep({
          input: transform({ plan }, ({ plan }) => ({ id: plan.delete_line_ids })),
        });
        return refreshPaymentCollectionForCartWorkflow.runAsStep({
          input: transform({ input, removed }, ({ input }) => ({ cart_id: input.cart_id })),
        });
      },
    );
    releaseLockStep({ key: transform({ input, changed }, ({ input }) => input.cart_id) });
    return new WorkflowResponse(transform({ plan }, ({ plan }) => ({ removed: plan.delete_line_ids.length })));
  },
);

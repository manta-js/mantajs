import { guardCompanyPaymentPreparationStep, assertCompanyPaymentReviewStep, createAuthorizedCompanyPaymentStep } from "./company-payment";
import { cartActionLine } from "../lib/cart-action-details";
import { getCart } from "../lib/context";
import { recordCartActionStep } from "./cart-action-audit";
import { refreshCompanyCartWorkflow } from "./company-cart-refresh";
import {
  createStep,
  createWorkflow,
  StepResponse,
  WorkflowResponse,
  transform,
  when,
} from "@medusajs/framework/workflows-sdk";
import {
  acquireLockStep,
  releaseLockStep,
  deleteLineItemsStep,
  emitEventStep,
  updateTaxLinesWorkflow,
  createPaymentCollectionForCartWorkflow,
  updatePaymentSessionClientDataWorkflow,
} from "@medusajs/medusa/core-flows";
import { CartWorkflowEvents } from "@medusajs/framework/utils";
import {
  guardCompanyCartMutation,
  type CompanyCartMutationInput,
} from "../lib/cart-hold";

/* Company Cart mutations that the native `validate` hooks do not cover. Each wrapper
 * takes the raw cart_id lock, checks Buyer access and purchase state in a step under
 * it, then composes the native workflow with runAsStep: as a sub-workflow the native
 * skips its own cart_id lock and release, so the lock is taken once and released
 * once, by the wrapper. A failure compensates the native steps, then the acquisition
 * step releases the lock. Wrappers are not stored: an HTTP retry is a new run that
 * takes the lock and re-checks. A parent composing them must hold cart_id itself. */

export type CompanyCartInput = {
  company_id: string;
  cart_id: string;
  customer_id: string;
};

// 30 s covers the checks and one native write and bounds a lock left by a dead process.

const b2bGuardCompanyCartMutationStep = createStep(
  "b2b-guard-company-cart-mutation",
  async (input: CompanyCartMutationInput, { container }) => {
    const guard = await guardCompanyCartMutation(container, input);
    const lines = input.line_ids ? (await getCart(container, input.cart_id)).items || [] : [];
    return new StepResponse({ ...guard, audit_items: lines.filter((line: any) => input.line_ids?.includes(line.id)).map((line: any) => cartActionLine(line, Number(line.quantity), 0)) });
  },
);

const b2bDeleteCompanyCartItemsWorkflow = createWorkflow(
  "b2b-delete-company-cart-items",
  (input: CompanyCartInput & { ids: string[] }) => {
    acquireLockStep({ key: input.cart_id, timeout: 2, ttl: 30 });
    const guard = b2bGuardCompanyCartMutationStep(
      transform({ input }, ({ input }) => ({
        company_id: input.company_id,
        cart_id: input.cart_id,
        customer_id: input.customer_id,
        line_ids: input.ids,
      })),
    );
    const deleted = deleteLineItemsStep(
      transform({ input, guard }, ({ input }) => input.ids),
    );
    const refreshed = refreshCompanyCartWorkflow.runAsStep({
      input: transform({ input, guard, deleted }, ({ input }) => ({
        cart_id: input.cart_id,
        company_id: input.company_id,
        customer_id: input.customer_id,
      })),
    });
    const event = emitEventStep({
      eventName: CartWorkflowEvents.UPDATED,
      data: transform({ input, refreshed }, ({ input }) => ({
        id: input.cart_id,
      })),
    });
    const activity = recordCartActionStep(transform({ input, event, guard }, ({ input, guard }) => ({ ...input, action: "items_deleted" as const, details: { items: guard.audit_items } })));
    releaseLockStep({
      key: transform({ activity, input, event }, ({ input }) => input.cart_id),
    });
    return new WorkflowResponse(guard);
  },
);

const b2bUpdateCompanyCartTaxesWorkflow = createWorkflow(
  "b2b-update-company-cart-taxes",
  (input: CompanyCartInput) => {
    acquireLockStep({ key: input.cart_id, timeout: 2, ttl: 30 });
    const guard = b2bGuardCompanyCartMutationStep(input);
    const updated = updateTaxLinesWorkflow.runAsStep({
      input: transform({ guard }, ({ guard }) => ({
        cart_id: guard.cart_id,
        force_tax_calculation: true,
      })),
    });
    const activity = recordCartActionStep(transform({ input, updated }, ({ input }) => ({ ...input, action: "taxes_updated" as const,  })));
    releaseLockStep({
      key: transform({ activity, input, updated }, ({ input }) => input.cart_id),
    });
    return new WorkflowResponse(guard);
  },
);

/** Native client-data update takes no cart lock at all; this wrapper adds it. */
const b2bUpdateCompanyPaymentSessionWorkflow = createWorkflow(
  "b2b-update-company-payment-session",
  (
    input: CompanyCartInput & {
      payment_session_id: string;
      payment_collection_id?: string;
      client_data: Record<string, unknown>;
    },
  ) => {
    acquireLockStep({ key: input.cart_id, timeout: 2, ttl: 30 });
    const guard = b2bGuardCompanyCartMutationStep(
      transform({ input }, ({ input }) => ({
        company_id: input.company_id,
        cart_id: input.cart_id,
        customer_id: input.customer_id,
        payment_session: {
          id: input.payment_session_id,
          collection_id: input.payment_collection_id,
        },
      })),
    );
    const updated = updatePaymentSessionClientDataWorkflow.runAsStep({
      input: transform({ input, guard }, ({ input, guard }) => ({
        payment_collection_id: guard.payment_collection_id!,
        payment_session_id: input.payment_session_id,
        client_data: input.client_data,
      })),
    });
    const activity = recordCartActionStep(transform({ input, updated }, ({ input }) => ({ ...input, action: "payment_session_updated" as const,  })));
    releaseLockStep({
      key: transform({ activity, input, updated }, ({ input }) => input.cart_id),
    });
    return new WorkflowResponse(updated);
  },
);

/** Returns the existing collection instead of failing like the native workflow. */
const b2bCreateCompanyPaymentCollectionWorkflow = createWorkflow(
  "b2b-create-company-payment-collection",
  (input: CompanyCartInput) => {
    acquireLockStep({ key: input.cart_id, timeout: 2, ttl: 30 });
    const guard = b2bGuardCompanyCartMutationStep(input);
    const created = when(
      "b2b-company-cart-without-payment-collection",
      { guard },
      ({ guard }) => !guard.payment_collection_id,
    ).then(() =>
      createPaymentCollectionForCartWorkflow.runAsStep({
        input: transform({ guard }, ({ guard }) => ({
          cart_id: guard.cart_id,
        })),
      }),
    );
    const activity = recordCartActionStep(transform({ input, created, guard }, ({ input, guard }) => ({ ...input, action: "payment_collection_created" as const, skip: !!guard.payment_collection_id, })));
    releaseLockStep({
      key: transform({ activity, input, created }, ({ input }) => input.cart_id),
    });
    return new WorkflowResponse(
      transform(
        { guard, created },
        ({ guard, created }) =>
          guard.payment_collection_id ?? (created as any)?.id ?? null,
      ),
    );
  },
);

/** Refresh, collection and provider session form one locked unit. The collection is
 * read before the refresh: the refresh only updates an existing one, and nothing else
 * can create it while the lock is held. A failure compensates the whole unit. */
const b2bCreateCompanyCartPaymentWorkflow = createWorkflow(
  "b2b-create-company-cart-payment",
  (
    input: CompanyCartInput & {
      provider_id: string;
      data?: Record<string, unknown>;
      expected_cart_updated_at?:string;
    },
  ) => {
    // A provider call runs under the lock: same 120 s TTL as native completion.
    acquireLockStep({ key: input.cart_id, timeout: 2, ttl: 120 });
    const guard = guardCompanyPaymentPreparationStep(
      transform({ input }, ({ input }) => ({
        company_id: input.company_id,
        cart_id: input.cart_id,
        customer_id: input.customer_id,
        provider_id: input.provider_id,
        expected_cart_updated_at:input.expected_cart_updated_at,
      })),
    );
    const refreshed = when("b2b-company-payment-needs-refresh",{guard},({guard})=>!guard.has_attempt).then(()=>refreshCompanyCartWorkflow.runAsStep({
      input: transform({ guard }, ({ guard }) => ({ cart_id: guard.cart_id })),
    }));
    const reviewed=assertCompanyPaymentReviewStep(transform({guard,refreshed},({guard})=>({cart_id:guard.cart_id,review_fingerprint:guard.review_fingerprint})));
    const created = when(
      "b2b-company-cart-payment-without-collection",
      { guard,reviewed },
      ({ guard }) => !guard.payment_collection_id,
    ).then(() =>
      createPaymentCollectionForCartWorkflow.runAsStep({
        input: transform({ guard, reviewed }, ({ guard }) => ({
          cart_id: guard.cart_id,
        })),
      }),
    );
    const session = createAuthorizedCompanyPaymentStep(transform({input,guard,created,reviewed},({input,guard,created})=>({
      ...input,payment_collection_id:guard.payment_collection_id??(created as {id:string}|undefined)?.id,
    })));
    // A retry can return the session already bound when this request took
    // the cart lock. It must not add another creation to the activity log.
    const activity = recordCartActionStep(transform({ input, guard, session }, ({ input, guard, session }) => ({
      ...input,
      action: "payment_session_created" as const,
      skip: guard.bound_session_id === session.id,
    })));
    releaseLockStep({
      key: transform({ activity, input, session }, ({ input }) => input.cart_id),
    });
    return new WorkflowResponse(session);
  },
);

export {
  b2bDeleteCompanyCartItemsWorkflow as deleteCompanyCartItemsWorkflow,
  b2bUpdateCompanyCartTaxesWorkflow as updateCompanyCartTaxesWorkflow,
  b2bUpdateCompanyPaymentSessionWorkflow as updateCompanyPaymentSessionWorkflow,
  b2bCreateCompanyPaymentCollectionWorkflow as createCompanyPaymentCollectionWorkflow,
  b2bCreateCompanyCartPaymentWorkflow as createCompanyCartPaymentWorkflow,
};

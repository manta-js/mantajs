import { assertNegotiationOrderPlacement } from "../lib/placement-role";
import { prepareSalesOrder } from "../../sales-scope";
import { assertNegotiationOrigin } from "../lib/features";
import {
  paymentCapability,
  optionalOrderSchedule as getOrderSchedule,
} from "../lib/payment-capability";
import type { MedusaContainer } from "@medusajs/framework/types";
import {
  createWorkflow,
  createStep,
  StepResponse,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk";
import { convertDraftOrderWorkflow } from "@medusajs/medusa/core-flows";
import { requireCompany } from "../../lib/context";
import { schedulePaymentDue } from "../lib/followup";
import { Modules } from "@medusajs/framework/utils";
import { order, service, appendHistory, b2b } from "../lib/context";
import { assertNoPendingNativeEdit } from "../lib/pending-edit";
import {
  commercialSignature,
  conflict,
  assertRevision,
  assertTransition,
} from "../lib/policy";
import { assertQuoteOpen } from "../lib/quote-policy";
import {
  ifUncommitted,
  recoverConfirmation,
  revertAttemptPayments,
} from "../lib/confirmation";
import { assertPropositionLease, withPropositionLease } from "../lib/lease";
import { cancelNative, runNative } from "../lib/native-step";
const key = (input: any) => ({
  proposition_id: input.proposition_id,
  order_id: input.order_id,
});
/** Last step and business commit: status=confirmed, written under the financial lease and
 * the service's follow-up lock only if the row is still published at the revision the route
 * checked. No compensator: once committed, the confirmation stays (first date, journal and
 * outbox kept). A failure after this attempt's commit returns it. */
const b2bFinishPropositionConfirmationStep = createStep(
  "b2b-finish-proposition-confirmation",
  async (input: any, { container }: any) => {
    await assertPropositionLease(input.proposition_id);
    return new StepResponse(
      await recoverConfirmation(
        container,
        { ...key(input), attempt: input.attempt },
        () => finishConfirmation(container, input),
      ),
    );
  },
);
async function finishConfirmation(container: any, input: any) {
  const p = await service(container).retrieveProposition(input.proposition_id);
  assertNegotiationOrigin(container, p.origin);
  await requireCompany(container, p.company_id, input.customer_id);
  assertQuoteOpen(p);
  const payments = paymentCapability(container);
  const currentPolicy = payments
    ? await payments.getPaymentPolicy(container, p.company_id, p.draft_order_id)
    : null;
  if (
    currentPolicy &&
    (currentPolicy.version !== input.prepared.policy_version ||
      currentPolicy.provenance.token !== input.prepared.policy_token)
  )
    conflict("Company payment conditions changed during confirmation");
  const native = await order(container, p.draft_order_id);
  if (commercialSignature(native) !== input.signature)
    conflict(
      "The native order changed during confirmation. Reload the proposition.",
    );
  const core = b2b(container);
  const [binding] = await core.listOrderContexts({
    order_id: p.draft_order_id,
  });
  if (!binding) conflict("Business attribution is missing");
  await core.updateOrderContexts({
    id: binding.id,
    placed_by_actor_type: "customer",
    placed_by_actor_id: input.customer_id,
    snapshot: {
      ...binding.snapshot,
      contact_email: native.email,
      billing_address: native.billing_address,
      shipping_address: native.shipping_address,
      proposition_id: p.id,
      revision: p.revision,
    },
  });
  // Read before the confirmation write: nothing fallible follows it. An unreadable
  // schedule closes the follow-up instead of inventing a payment expectation.
  const payment_due = await getOrderSchedule(container, p.draft_order_id)
    .then((view) => schedulePaymentDue(view))
    .catch(() => false);
  // The commit records which attempt wrote it and which sessions and requests it engaged,
  // so later compensations can tell its funds from a failed attempt's own.
  const { proposition } = await service(container).applyCommercialFact({
    id: p.id,
    company_id: p.company_id,
    update: {
      status: "confirmed",
      order_id: p.draft_order_id,
      payment_code: input.payment_code,
      confirmed_by: input.customer_id,
      confirmed_at: new Date(),
      history: appendHistory(p, "confirmed", input.customer_id, {
        payment_code: input.payment_code,
        attempt: input.attempt,
        sessions: input.payments.map((i: any) => i.session.id),
        requests: input.payments.map((i: any) => i.request.id),
      }),
    },
    expect: { revision: input.revision, status: "published" },
    fact: "confirmed",
    actor: { type: "customer", id: input.customer_id },
    payment_due,
  });
  return proposition;
}
const b2bPrepareBankTransferCommitmentStep = createStep(
  "b2b-prepare-bank-transfer-commitment",
  async (input: any, { container }: any) => {
    try {
      const payments = paymentCapability(container);
      if (!payments) return new StepResponse(input);
      const submission = await payments.prepareBankSubmission(container, {
        company_id: input.prepared.company_id,
        order_id: input.order_id,
        customer_id: input.customer_id,
        term_release: input.prepared.schedule.release,
        providers: input.prepared.schedule.installments.map(
          (i: any) => i.provider_id,
        ),
      });
      return new StepResponse(input, submission ? key(input) : null);
    } catch (error) {
      await revertAttemptPayments(container, input);
      throw error;
    }
  },
  async (
    data: { proposition_id: string; order_id: string } | null | undefined,
    { container }: any,
  ) => {
    if (data)
      await ifUncommitted(container, data, () =>
        paymentCapability(container)?.removeBankSubmission(
          container,
          data.order_id,
        ),
      );
  },
);
const b2bCompleteBankTransferCommitmentStep = createStep(
  "b2b-complete-bank-transfer-commitment",
  async (input: any, { container }: any) => {
    await paymentCapability(container)?.completeBankSubmission(
      container,
      input.order_id,
    );
    return new StepResponse(input);
  },
);
const b2bAuthorizePropositionInstallmentsStep = createStep(
  "b2b-authorize-proposition-installments",
  async (input: any, { container }: any) => {
    try {
      for (const item of input.payments) {
        const payment = await container
          .resolve(Modules.PAYMENT)
          .authorizePaymentSession(item.session.id, {});
        const session = await container
          .resolve(Modules.PAYMENT)
          .retrievePaymentSession(item.session.id);
        if (!["authorized", "pending_authorization"].includes(session.status))
          conflict(
            session.status === "requires_more"
              ? "Payment requires further authentication"
              : "Payment authorization failed",
          );
        if (
          input.prepared.schedule.confirmation === "authorization" &&
          !payment
        )
          conflict("Immediate payment has not been authorized");
      }
      await requireCompany(
        container,
        input.prepared?.company_id ??
          (await service(container).retrieveProposition(input.proposition_id))
            .company_id,
        input.customer_id,
      );
      assertQuoteOpen(
        await service(container).retrieveProposition(input.proposition_id),
      );
      const payments = paymentCapability(container);
      const current = payments
        ? await payments.getPaymentPolicy(
            container,
            input.prepared.company_id,
            input.order_id,
          )
        : null;
      if (
        current &&
        (current.version !== input.prepared.policy_version ||
          current.provenance.token !== input.prepared.policy_token)
      )
        conflict("Company payment conditions changed; review again");
      return new StepResponse(input, input);
    } catch (error) {
      await revertAttemptPayments(container, input);
      throw error;
    }
  },
  async (input: any, { container }: any) => {
    if (input) await revertAttemptPayments(container, input);
  },
);
/** First step: the workflow runs only inside the proposition's financial lease. A run that
 * does not come through confirmProposition stops here, before any effect. */
const b2bRequirePropositionLeaseStep = createStep(
  "b2b-require-proposition-lease",
  async (input: any) => {
    await assertPropositionLease(input.proposition_id);
    return new StepResponse(input);
  },
);
/** Real native conversion, run with its own transaction ID. Its compensator cancels it
 * natively (draft flag, reservations, tax lines) only while no confirmation is committed,
 * checked under the lease; after the commit the conversion stays and nothing throws. */
const b2bConvertPropositionDraftOrderStep = createStep(
  "b2b-convert-proposition-draft-order",
  async (input: any, stepContext: any) => {
    const native = await runNative(
      convertDraftOrderWorkflow,
      { id: input.order_id },
      stepContext,
    );
    return new StepResponse(input, {
      ...key(input),
      transaction_id: native.transaction_id,
      snapshot: native.snapshot,
    });
  },
  async (data: any, stepContext: any) => {
    if (!data?.snapshot) return;
    await ifUncommitted(stepContext.container, data, () =>
      cancelNative(convertDraftOrderWorkflow, data.snapshot, stepContext),
    );
  },
);
const b2bCommitPropositionPaymentScheduleStep = createStep(
  "b2b-commit-proposition-payment-schedule",
  async (input: any, { container }: any) => {
    const payments = paymentCapability(container);
    if (!payments) return new StepResponse(input);
    await payments.commitOrderSchedule(container, {
      order_id: input.order_id,
      company_id: input.prepared.company_id,
      prepared: input.prepared,
    });
    return new StepResponse(input, key(input));
  },
  async (
    data: { proposition_id: string; order_id: string } | undefined,
    { container }: any,
  ) => {
    if (data)
      await ifUncommitted(container, data, () =>
        paymentCapability(container)?.deleteOrderSchedule(
          container,
          data.order_id,
        ),
      );
  },
);
const b2bConfirmPropositionWorkflow = createWorkflow(
  "b2b-confirm-proposition",
  (input: any) => {
    const leased = b2bRequirePropositionLeaseStep(input);
    const bankPrepared = b2bPrepareBankTransferCommitmentStep(leased);
    const authorized = b2bAuthorizePropositionInstallmentsStep(bankPrepared);
    const converted = b2bConvertPropositionDraftOrderStep(authorized);
    const committed = b2bCommitPropositionPaymentScheduleStep(converted);
    const bankCompleted = b2bCompleteBankTransferCommitmentStep(committed);
    const proposition = b2bFinishPropositionConfirmationStep(bankCompleted);
    return new WorkflowResponse(proposition);
  },
);

export type ConfirmPropositionInput = {
  proposition_id: string;
  order_id: string;
  customer_id: string;
  payment_code?: string;
  revision: number;
  attempt: string;
  signature: string;
  prepared: any;
  payments: { session: { id: string }; request: { id: string } }[];
};

/** Only entry point of the confirmation: the workflow and its compensations run inside
 * the proposition's PostgreSQL lease (reentrant if the caller already holds it). A lost
 * response after this attempt's commit returns the committed proposition. */
export async function confirmProposition(
  scope: MedusaContainer,
  input: ConfirmPropositionInput,
) {
  return withPropositionLease(scope, input.proposition_id, async () => {
    const proposition = await service(scope).retrieveProposition(
      input.proposition_id,
    );
    assertNegotiationOrigin(scope, proposition.origin);
    if (proposition.draft_order_id !== input.order_id)
      conflict("This draft belongs to another negotiation");
    if (proposition.status !== "confirmed") {
      assertRevision(proposition, input.revision);
      assertTransition(proposition.status, "confirm");
      await assertNoPendingNativeEdit(scope, proposition);
      await assertNegotiationOrderPlacement(scope, proposition.company_id, input.customer_id);
      const native = await order(scope, proposition.draft_order_id);
      await prepareSalesOrder(
        scope,
        proposition.draft_order_id,
        proposition.company_id,
        { ...native, proposition_id: proposition.id },
        { type: "customer", id: input.customer_id },
        {
          id: input.attempt,
          replaceUncommitted: native.is_draft_order === true,
        },
      );
    }
    return recoverConfirmation(
      scope,
      { ...key(input), attempt: input.attempt },
      async () =>
        (await b2bConfirmPropositionWorkflow(scope).run({ input })).result,
    );
  });
}

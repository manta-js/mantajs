import { verifyMerchantPlacement, type MerchantPlacement } from "../lib/merchant-placement";
import { installDraftPaymentGuard, withMerchantDraftPlacementInvocation, withDraftPlacementInvocation, registerDraftPlacementResumer } from "../lib/draft-payment-guard";
import { acceptProposition } from "../lib/commercial-acceptance";
import { prepareNegotiatedDraftPlacement, liveDraftAttempt, storedDraftAttempt, advanceDraftAttempt, verifyDraftAttempt, commitDraftPlacement, compensateDraftPlacement, reconcileDraftAttempt } from "../lib/draft-placement";
import { nativeNegotiatedDraft } from "../lib/draft-purchase";
import { assertNegotiationOrderPlacement } from "../lib/placement-role";
import { prepareSalesOrder, commitSalesOrder } from "@mantajs/core/sales-scope";
import { assertNegotiationOrigin } from "../lib/features";
import {
  paymentCapability,
  optionalOrderSchedule as getOrderSchedule,
} from "../lib/payment-capability";
import type { MedusaContainer } from "@medusajs/framework/types";
import {
  createWorkflow,
  createStep as nativeCreateStep,
  StepResponse,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk";
import { convertDraftOrderWorkflow } from "@medusajs/medusa/core-flows";
import { requireCompany } from "@mantajs/core/lib/context";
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
/** Persisted workflow handlers reacquire the same PG lease after process replay. */
const createStep = (name: string, invoke: (input: any, context: any) => Promise<any>, compensate?: (input: any, context: any) => Promise<any>) => nativeCreateStep(name,
  async (input: any, context: any) => withPropositionLease(context.container, input.proposition_id, () => invoke(input, context)),
  compensate ? async (input: any, context: any) => input?.proposition_id ? withPropositionLease(context.container, input.proposition_id, () => compensate(input, context)) : compensate(input, context) : undefined,
);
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
  const placement = input.draft_placement_attempt_id ? await storedDraftAttempt(container, input.draft_placement_attempt_id) : null;
  if (input.merchant_placement) await verifyMerchantPlacement(container, p, input.merchant_placement, { converted: true });
  else if (!placement || placement.state !== "committed") {
    await requireCompany(container, p.company_id, input.customer_id);
    assertQuoteOpen(p);
  }
  const payments = paymentCapability(container);
  const currentPolicy = !input.merchant_placement && payments && placement?.state !== "committed"
    ? await payments.getPaymentPolicy(container, p.company_id, p.draft_order_id)
    : null;
  if (
    placement?.state !== "committed" && currentPolicy &&
    (currentPolicy.version !== input.prepared.policy_version ||
      currentPolicy.provenance.token !== input.prepared.policy_token)
  )
    conflict("Company payment conditions changed during confirmation");
  const native = await order(container, p.draft_order_id);
  if (native.is_draft_order !== false) conflict("Sales and commercial confirmation require the actual converted native Order");
  if (!placement && commercialSignature(native) !== input.signature)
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
    placed_by_actor_type: input.merchant_placement ? "user" : "customer",
    placed_by_actor_id: input.merchant_placement?.actor_id ?? input.customer_id,
    snapshot: {
      ...binding.snapshot,
      contact_email: native.email,
      billing_address: native.billing_address,
      shipping_address: native.shipping_address,
      proposition_id: p.id,
      revision: p.revision,
    },
  });
  // The prepared responsibility snapshot survives replay; only a real Order with
  // committed initial receipts can publish its Sales fact.
  await commitSalesOrder(container, native.id);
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
      confirmed_by: input.merchant_placement ? null : input.customer_id,
      confirmed_at: new Date(),
      history: appendHistory(p, "confirmed", input.merchant_placement?.actor_id ?? input.customer_id, {
        ...(input.merchant_placement ? { actor_type: "user", merchant_conversion: true } : {}),
        order_total: native.total,
        payment_code: input.payment_code,
        attempt: input.attempt,
        sessions: input.payments.map((i: any) => i.session.id),
        requests: input.payments.flatMap((i: any) => i.request ? [i.request.id] : []),
      }),
    },
    expect: { revision: input.revision, status: "published" },
    fact: "confirmed",
    actor: input.merchant_placement ? { type: "user", id: input.merchant_placement.actor_id } : { type: "customer", id: input.customer_id },
    payment_due,
  });
  return proposition;
}
const b2bPrepareBankTransferCommitmentStep = createStep(
  "b2b-prepare-bank-transfer-commitment",
  async (input: any, { container }: any) => {
    try {
      const payments = paymentCapability(container);
      if (!payments || input.merchant_placement) return new StepResponse(input);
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
    if (input.merchant_placement) return new StepResponse(input);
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
      if (input.merchant_placement) {
        const p = await service(container).retrieveProposition(input.proposition_id);
        await verifyMerchantPlacement(container, p, input.merchant_placement);
        return new StepResponse(input);
      }
      if (!input.prepared && input.provider_id && input.payments.length !== 1)
        conflict("Missing payment session");
      for (const item of input.payments) {
        if (!input.prepared) {
          const native = await container.resolve(Modules.PAYMENT).retrievePaymentSession(item.session.id);
          if (!input.provider_id || native.provider_id !== input.provider_id || native.status !== "authorized")
            conflict("Payment has not been authorized");
          continue;
        }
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
    const convert = () => runNative(convertDraftOrderWorkflow, { id: input.order_id }, stepContext);
    const native = input.merchant_placement
      ? await withMerchantDraftPlacementInvocation(input.merchant_placement, "conversion", convert)
      : await withDraftPlacementInvocation(input.draft_placement_attempt_id, "conversion", convert);
    if (input.draft_placement_attempt_id) {
      const attempt = await storedDraftAttempt(stepContext.container, input.draft_placement_attempt_id);
      await advanceDraftAttempt(stepContext.container, attempt, { native_conversion: native.snapshot });
    }
    if (native.errors?.length) {
      if (input.draft_placement_attempt_id && native.transaction_state === "reverted")
        await compensateDraftPlacement(stepContext.container, await storedDraftAttempt(stepContext.container, input.draft_placement_attempt_id), true);
      throw native.errors[0].error;
    }
    return new StepResponse(input, {
      ...key(input),
      transaction_id: native.transaction_id,
      snapshot: native.snapshot,
      draft_placement_attempt_id: input.draft_placement_attempt_id,
      merchant_placement: input.merchant_placement,
    });
  },
  async (data: any, stepContext: any) => {
    if (!data?.snapshot) return;
    await ifUncommitted(stepContext.container, data, () =>
      data.merchant_placement
        ? withMerchantDraftPlacementInvocation(data.merchant_placement, "rollback", () => cancelNative(convertDraftOrderWorkflow, data.snapshot, stepContext))
        : withDraftPlacementInvocation(data.draft_placement_attempt_id, "rollback", () => cancelNative(convertDraftOrderWorkflow, data.snapshot, stepContext)),
    );
    if (data.draft_placement_attempt_id) {
      const attempt = await storedDraftAttempt(stepContext.container, data.draft_placement_attempt_id);
      const native = await nativeNegotiatedDraft(stepContext.container, data.order_id);
      if (native.is_draft_order === true) await compensateDraftPlacement(stepContext.container, attempt, true);
    }
  },
);
const b2bCommitPropositionPaymentScheduleStep = createStep(
  "b2b-commit-proposition-payment-schedule",
  async (input: any, { container }: any) => {
    const payments = paymentCapability(container);
    if (!payments || input.merchant_placement) return new StepResponse(input);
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
const b2bCommitDraftPlacementStep = createStep("b2b-commit-draft-placement-receipts", async (input: any, { container }: any) => {
  if (input.draft_placement_attempt_id) {
    const attempt = await commitDraftPlacement(container, input.draft_placement_attempt_id, input.order_id);
    await advanceDraftAttempt(container, attempt, { state: "committed", order_id: input.order_id });
  }
  return new StepResponse(input);
});
const b2bConfirmPropositionWorkflow = createWorkflow(
  { name: "b2b-confirm-proposition", store: true, retentionTime: 3 * 24 * 60 * 60 },
  (input: any) => {
    const leased = b2bRequirePropositionLeaseStep(input);
    const bankPrepared = b2bPrepareBankTransferCommitmentStep(leased);
    const authorized = b2bAuthorizePropositionInstallmentsStep(bankPrepared);
    const converted = b2bConvertPropositionDraftOrderStep(authorized);
    const committed = b2bCommitPropositionPaymentScheduleStep(converted);
    const bankCompleted = b2bCompleteBankTransferCommitmentStep(committed);
    const reservationCommitted = b2bCommitDraftPlacementStep(bankCompleted);
    const proposition = b2bFinishPropositionConfirmationStep(reservationCommitted);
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
  payments: { session: { id: string }; request?: { id: string } }[];
  draft_placement_attempt_id?: string;
};

/** Only entry point of the confirmation: the workflow and its compensations run inside
 * the proposition's PostgreSQL lease (reentrant if the caller already holds it). A lost
 * response after this attempt's commit returns the committed proposition. */
export async function confirmProposition(
  scope: MedusaContainer,
  input: ConfirmPropositionInput,
) {
  installDraftPaymentGuard(scope);
  return withPropositionLease(scope, input.proposition_id, async () => {
    const proposition = await service(scope).retrieveProposition(
      input.proposition_id,
    );
    assertNegotiationOrigin(scope, proposition.origin);
    if (proposition.draft_order_id !== input.order_id)
      conflict("This draft belongs to another negotiation");
    if (proposition.status === "confirmed") {
      if (proposition.order_id !== input.order_id || proposition.confirmed_by !== input.customer_id || (proposition.payment_code ?? undefined) !== input.payment_code) conflict("This proposition was confirmed by another buyer or payment");
      return proposition;
    }
    assertRevision(proposition, input.revision); assertTransition(proposition.status, "confirm");
    const live = await liveDraftAttempt(scope, input.order_id);
    if (live) {
      const verified = await verifyDraftAttempt(scope, live, input.customer_id);
      if (verified.order.is_draft_order === false) {
        const saved = live.confirmation_input;
        if (!saved?.signature) return reconcileDraftAttempt(scope, live, "Converted Draft is missing its original confirmation input");
        const committed = await commitDraftPlacement(scope, live.id, input.order_id);
        if (committed.state !== "committed") await advanceDraftAttempt(scope, committed, { state: "committed", order_id: input.order_id });
        return finishConfirmation(scope, { ...saved, draft_placement_attempt_id: live.id });
      }
    }
    await assertNoPendingNativeEdit(scope, proposition);
    await assertNegotiationOrderPlacement(scope, proposition.company_id, input.customer_id);
    const [acceptance] = await service(scope).listPropositionAcceptances({ proposition_id: proposition.id, company_id: proposition.company_id, revision: proposition.revision }, { take: 1 });
    if (!acceptance) await acceptProposition(scope, { company_id: proposition.company_id, proposition_id: proposition.id, customer_id: input.customer_id, revision: input.revision });
    let placement = await prepareNegotiatedDraftPlacement(scope, { company_id: proposition.company_id, customer_id: input.customer_id, draft_order_id: input.order_id });
    input = { ...input, attempt: placement.id, draft_placement_attempt_id: placement.id };
    if (placement.confirmation_input?.signature) input = { ...placement.confirmation_input, draft_placement_attempt_id: placement.id };
    else placement = await advanceDraftAttempt(scope, placement, { confirmation_input: { ...placement.confirmation_input, ...input } });
    const native = await nativeNegotiatedDraft(scope, proposition.draft_order_id);
    await prepareSalesOrder(scope, proposition.draft_order_id, proposition.company_id, { ...native, total: native.raw_total ?? native.total, proposition_id: proposition.id }, { type: "customer", id: input.customer_id }, { id: placement.id, replaceUncommitted: native.is_draft_order === true });
    await advanceDraftAttempt(scope, placement, { state: "converting" });
    return recoverConfirmation(
      scope,
      { ...key(input), attempt: input.attempt },
      async () =>
        (await b2bConfirmPropositionWorkflow(scope).run({ input, context: { transactionId: input.attempt } })).result,
    );
  });
}

// Native verified payment callbacks resume the original persisted input, never a new quota.
registerDraftPlacementResumer(confirmProposition);

/** Explicit merchant conversion uses the same durable native conversion and Sales
 * commit as checkout, without manufacturing Buyer acceptance or payment funds. */
export async function confirmMerchantProposition(scope: MedusaContainer, intent: MerchantPlacement) {
  installDraftPaymentGuard(scope);
  return withPropositionLease(scope, intent.proposition_id, async () => {
    const p = await service(scope).retrieveProposition(intent.proposition_id);
    assertNegotiationOrigin(scope, p.origin);
    assertRevision(p, intent.revision);
    if (p.status === "confirmed") {
      const last = (p.history ?? []).filter((entry: any) => entry.action === "confirmed").at(-1);
      if (!last?.merchant_conversion || last.actor_id !== intent.actor_id || last.attempt !== intent.attempt)
        conflict("This proposal was converted by another actor or checkout");
      return p;
    }
    const native = await verifyMerchantPlacement(scope, p, intent, { converted: true });
    const input = { proposition_id: p.id, order_id: p.draft_order_id, revision: p.revision, attempt: intent.attempt, signature: intent.signature, payments: [], merchant_placement: intent };
    await prepareSalesOrder(scope, native.id, p.company_id, { ...native, total: native.raw_total ?? native.total, proposition_id: p.id }, { type: "user", id: intent.actor_id }, { id: intent.attempt, replaceUncommitted: native.is_draft_order === true });
    if (native.is_draft_order === false) return recoverConfirmation(scope, { ...key(input), attempt: intent.attempt }, () => finishConfirmation(scope, input));
    return recoverConfirmation(scope, { ...key(input), attempt: intent.attempt }, async () => (await b2bConfirmPropositionWorkflow(scope).run({ input, context: { transactionId: intent.attempt } })).result);
  });
}

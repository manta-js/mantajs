import {
  createStep,
  createWorkflow,
  StepResponse,
  WorkflowResponse,
  transform,
  when,
} from "@medusajs/framework/workflows-sdk";
import { acquireLockStep, releaseLockStep } from "@medusajs/medusa/core-flows";
import { bankCompleteCartWorkflow } from "@b2b/bank-transfer/workflows";
import {
  MedusaError,
  ContainerRegistrationKeys,
} from "@medusajs/framework/utils";
import { requireCart, requireCompany } from "@mantajs/core/workflows";
import {
  paymentService,
  getPaymentPolicy,
  requirePaymentProvider,
} from "../lib/policy";
import {
  getBankSettings,
  getBankTransferState,
  isBankProvider,
} from "../lib/bank-transfer";
import {
  prepareOrderSchedule,
  commitOrderSchedule,
  deleteOrderSchedule,
} from "../lib/order-schedule";
import { recordBankCartPlacement } from "./bank-placement";
const companyBankCartPrepare = createStep(
  "company-bank-cart-prepare",
  async (input: any, { container }: any) => {
    const cart = await requireCart(
      container,
      input.company_id,
      input.cart_id,
      input.customer_id,
    );
    if (cart.completed_at) {
      const { data } = await container
        .resolve(ContainerRegistrationKeys.QUERY)
        .graph({
          entity: "order_cart",
          fields: ["order_id"],
          filters: { cart_id: cart.id },
        });
      const orderId = data[0]?.order_id;
      const [schedule] = orderId
        ? await paymentService(container).listOrderPaymentSchedules({
            order_id: orderId,
          })
        : [];
      const state = orderId
        ? await getBankTransferState(container, orderId)
        : null;
      const requests = orderId
        ? await paymentService(container).listPaymentRequests({
            order_id: orderId,
          })
        : [];
      if (
        schedule?.company_id === input.company_id &&
        state?.committed &&
        requests.length
      )
        return new StepResponse({ ...input, existing_order_id: orderId });
      throw new MedusaError(
        MedusaError.Types.CONFLICT,
        "Company bank checkout is incomplete; resume its stored workflow transaction before retrying",
      );
    }
    const session = cart.payment_collection?.payment_sessions?.find(
      (s: any) =>
        isBankProvider(s.provider_id) &&
        !["canceled", "error"].includes(s.status),
    );
    if (!session)
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        "Select bank transfer before completing this company cart",
      );
    const method = await requirePaymentProvider(
      container,
      input.company_id,
      session.provider_id,
    );
    const prepared = await prepareOrderSchedule(container, {
      company_id: input.company_id,
      method_code: method.code,
      total: Number(cart.total),
      currency_code: cart.currency_code,
      anchor: new Date().toISOString(),
    });
    const settings = await getBankSettings(container);
    return new StepResponse({
      ...input,
      prepared,
      session_id: session.id,
      collection_id: cart.payment_collection.id,
      provider_id: session.provider_id,
      policy: {
        acceptance: settings.acceptance,
        release: settings.release,
        term_release: prepared.schedule.release,
      },
    });
  },
);
const companyBankCartCommitSchedule = createStep(
  "company-bank-cart-commit-schedule",
  async (input: any, { container }: any) => {
    const svc = paymentService(container);
    let requestId: string | undefined;
    const [priorSchedule] = await svc.listOrderPaymentSchedules({
      order_id: input.order_id,
    });
    if (priorSchedule)
      throw new MedusaError(
        MedusaError.Types.CONFLICT,
        "An accepted payment schedule already exists",
      );
    const removeOwnSchedule = async () => {
      const [row] = await svc.listOrderPaymentSchedules({
        order_id: input.order_id,
      });
      if (row?.signature === input.prepared.signature)
        await deleteOrderSchedule(container, input.order_id);
    };
    try {
      await requireCompany(container, input.company_id, input.customer_id);
      const current = await getPaymentPolicy(container, input.company_id);
      if (current.provenance.token !== input.prepared.policy_token)
        throw new MedusaError(
          MedusaError.Types.NOT_ALLOWED,
          "Company payment conditions changed during checkout; review them again",
        );
      const request = await svc.createPaymentRequests({
        order_id: input.order_id,
        request_key: `${input.order_id}:initial:bank-cart`,
        amount: input.prepared.schedule.total,
        currency_code: input.prepared.schedule.currency_code,
        provider_id: input.provider_id,
        allocation_plan: input.prepared.schedule.installments.map((i: any) => ({
          code: i.code,
          amount: i.amount,
        })),
        payment_collection_id: input.collection_id,
        payment_session_id: input.session_id,
        status: "pending",
        created_by: input.customer_id,
      });
      requestId = request.id;
      await commitOrderSchedule(container, {
        order_id: input.order_id,
        company_id: input.company_id,
        prepared: input.prepared,
        initial_payment_collection_id: input.collection_id,
      });
      await recordBankCartPlacement(container, {
        order_id: input.order_id,
        company_id: input.company_id,
        customer_id: input.customer_id,
      });
      return new StepResponse(
        { id: input.order_id },
        {
          order_id: input.order_id,
          request_id: requestId,
          signature: input.prepared.signature,
        },
      );
    } catch (error) {
      await removeOwnSchedule();
      if (requestId) await svc.deletePaymentRequests(requestId);
      throw error;
    }
  },
  async (previous: any, { container }: any) => {
    if (!previous) return;
    const [row] = await paymentService(container).listOrderPaymentSchedules({
      order_id: previous.order_id,
    });
    if (row?.signature === previous.signature)
      await deleteOrderSchedule(container, previous.order_id);
    await paymentService(container).deletePaymentRequests(previous.request_id);
  },
);
const companyBankCartResult = createStep(
  "company-bank-cart-result",
  async ({
    prepared,
    created,
  }: {
    prepared: { existing_order_id?: string };
    created?: { id: string };
  }) => {
    if (prepared.existing_order_id)
      return new StepResponse({ id: prepared.existing_order_id });
    if (!created?.id)
      throw new MedusaError(
        MedusaError.Types.UNEXPECTED_STATE,
        "Company bank checkout did not return an order",
      );
    return new StepResponse(created);
  },
);

export const companyBankCartWorkflow = createWorkflow(
  { name: "company-bank-cart", store: true, retentionTime: 3 * 24 * 60 * 60 },
  (input: any) => {
    acquireLockStep({ key: input.cart_id, timeout: 30, ttl: 120 });
    const prepared = companyBankCartPrepare(input);
    const created = when(
      "create-company-bank-cart",
      { prepared },
      ({ prepared }) => !prepared.existing_order_id,
    ).then(() => {
      const completed = bankCompleteCartWorkflow.runAsStep({
        input: transform({ prepared }, ({ prepared }) => ({
          id: prepared.cart_id,
          policy: prepared.policy,
        })),
      });
      return companyBankCartCommitSchedule(
        transform({ prepared, completed }, ({ prepared, completed }) => ({
          ...prepared,
          order_id: completed.id,
        })),
      );
    });
    const result = companyBankCartResult({ prepared, created });
    releaseLockStep({
      key: transform({ input, result }, ({ input }) => input.cart_id),
    });
    return new WorkflowResponse(result);
  },
);

import {
  createStep,
  createWorkflow,
  StepResponse,
  WorkflowResponse,
  transform,
} from "@medusajs/framework/workflows-sdk";
import {
  completeCartWorkflow,
  acquireLockStep,
  releaseLockStep,
} from "@medusajs/medusa/core-flows";
import {
  bankService,
  nativeCart,
  prepareCartBankIntent,
  bindCartBankIntent,
  compensateCartBankBinding,
  type BankPolicy,
} from "../lib/bank-transfer";
type Input = { id: string; policy?: Partial<BankPolicy> };
type IntentSnapshot = {
  id: string;
  cart_id: string;
  customer_id: string;
  settings: Record<string, unknown>;
  commercial_digest: string;
  proof_id: string | null;
  order_id: string | null;
};
const prepareBankCartIntentStep = createStep(
  "prepare-bank-cart-intent",
  async (input: Input, { container }) => {
    const cart = await nativeCart(container, input.id);
    const [prior] = await bankService(container).listBankTransferIntents({
      cart_id: input.id,
    });
    if (cart.completed_at && prior?.order_id)
      return new StepResponse(input, null);
    const previous: IntentSnapshot | null = prior
      ? {
          id: prior.id,
          cart_id: prior.cart_id,
          customer_id: prior.customer_id,
          settings: prior.settings,
          commercial_digest: prior.commercial_digest,
          proof_id: prior.proof_id,
          order_id: prior.order_id,
        }
      : null;
    const intent = await prepareCartBankIntent(container, cart, input.policy);
    return new StepResponse(input, intent ? { id: intent.id, previous } : null);
  },
  async (
    change: { id: string; previous: IntentSnapshot | null } | null,
    { container },
  ) => {
    if (!change) return;
    if (change.previous)
      await bankService(container).updateBankTransferIntents(change.previous);
    else await bankService(container).deleteBankTransferIntents(change.id);
  },
);
const bindBankCartOrderStep = createStep(
  "bind-bank-cart-order",
  async (
    input: { id: string; cart_id: string; allowBusiness: boolean },
    { container },
  ) => {
    const [prior] = await bankService(container).listBankTransferSubmissions({
      order_id: input.id,
    });
    if (prior?.committed) return new StepResponse({ id: input.id }, null);
    try {
      const row = await bindCartBankIntent(
        container,
        input.id,
        input.cart_id,
        input.allowBusiness,
      );
      return new StepResponse(
        { id: input.id },
        row ? { order_id: input.id, cart_id: input.cart_id } : null,
      );
    } catch (error) {
      await compensateCartBankBinding(container, input.id, input.cart_id);
      throw error;
    }
  },
  async (
    input: { order_id: string; cart_id: string } | null,
    { container },
  ) => {
    if (input)
      await compensateCartBankBinding(container, input.order_id, input.cart_id);
  },
);
export const bankCompleteCartWorkflow = createWorkflow(
  { name: "bank-complete-cart", store: true, retentionTime: 3 * 24 * 60 * 60 },
  (input: Input) => {
    const key = transform({ input }, ({ input }) => input.id);
    acquireLockStep({ key, timeout: 15, ttl: 90 });
    const prepared = prepareBankCartIntentStep(input);
    const order = completeCartWorkflow.runAsStep({ input: prepared });
    const committed = bindBankCartOrderStep(
      transform({ prepared, order }, ({ prepared, order }) => ({
        id: order.id,
        cart_id: prepared.id,
        allowBusiness: prepared.policy !== undefined,
      })),
    );
    releaseLockStep({ key: transform({ key, committed }, ({ key }) => key) });
    return new WorkflowResponse(committed);
  },
);

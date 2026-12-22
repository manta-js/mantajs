import { b2bLinkAppliedDraftPromotionsWorkflow } from "./draft-applied-promotions";
import { protectedValidationHook } from "../lib/protected-hook";
import {
  createHook,
  createStep,
  createWorkflow,
  StepResponse,
  WorkflowResponse,
  transform,
} from "@medusajs/framework/workflows-sdk";
import {
  createOrderWorkflow,
  emitEventStep,
} from "@medusajs/medusa/core-flows";
import type { MedusaContainer } from "@medusajs/framework/types";
import { MedusaError, OrderStatus } from "@medusajs/framework/utils";
import {
  b2bOpenCompanyOrderPlacement,
  prepareCompanyOrderInput,
  type CreateCompanyOrderInput,
} from "./company-order";
import { core, getCart, nativeAddress } from "../lib/context";
import {
  backendPurchaseInput,
  hookSnapshot,
  validatePurchase,
} from "../lib/extension-runtime";
import {
  B2BEvents,
  B2B_EVENT_SCHEMA_VERSION,
  type B2BDraftOrderCreatedPayload,
} from "../extensions/events";
import type { B2BPurchaseInput } from "../extensions/types";

export type CreateCompanyDraftOrderInput = Omit<
  CreateCompanyOrderInput,
  "items" | "shipping_address_id"
> & {
  shipping_address_id?: string | null;
  items?: {
    variant_id?: string | null;
    title?: string | null;
    quantity: number;
    unit_price?: number | null;
    metadata?: Record<string, unknown> | null;
  }[];
  promo_codes?: string[];
  shipping_methods?: {
    name: string;
    shipping_option_id: string;
    amount: number;
    data?: Record<string, unknown>;
  }[];
  locale?: string;
  no_notification_order?: boolean;
  /** Privileged server-side cart preparation inputs, never accepted by the draft HTTP schema. */
  source_cart_id?: string;
  draft_order_id?: string;
  cart_preparation_id?: string;
};
/** Native Order creation with trusted Company data. Drafts never reserve inventory here;
 * Medusa's convertDraftOrderWorkflow owns reservation and placement. */
export async function prepareCompanyDraftInput(
  container: MedusaContainer,
  input: CreateCompanyDraftOrderInput,
) {
  const {shipping_address_id, ...orderInput} = input;
  const prepared = await prepareCompanyOrderInput(container, {
    ...orderInput,
    shipping_address_id: shipping_address_id ?? undefined,
    items: input.items ?? [],
  } as CreateCompanyOrderInput);
  let source: any = null;
  if (input.source_cart_id) {
    const [binding] = await core(container).listCartContexts({
      cart_id: input.source_cart_id,
      company_id: input.company_id,
    });
    if (!binding)
      throw new MedusaError(
        MedusaError.Types.NOT_FOUND,
        "Company source cart not found",
      );
    source = await getCart(container, input.source_cart_id);
    if (input.cart_preparation_id) {
      const [preparation] = await core(container).listCartDraftPreparations({
        id: input.cart_preparation_id,
        company_id: input.company_id,
        cart_id: input.source_cart_id,
        actor_id: input.actor_id,
      });
      if (!preparation || preparation.draft_order_id !== input.draft_order_id)
        throw new MedusaError(
          MedusaError.Types.INVALID_DATA,
          "Cart draft preparation identity is inconsistent",
        );
      source = preparation.snapshot;
    }
  }
  return {
    ...prepared,
    // An explicit null leaves delivery to checkout. The default still applies to ordinary drafts.
    ...(shipping_address_id === null ? {shipping_address: undefined} : {}),
    ...(input.draft_order_id ? { id: input.draft_order_id } : {}),
    ...(source
      ? {
          shipping_address: source.shipping_address
            ? nativeAddress(source.shipping_address)
            : undefined,
          billing_address: source.billing_address
            ? nativeAddress(source.billing_address)
            : prepared.billing_address,
        }
      : {}),
    metadata: {
      ...prepared.metadata,
      ...(input.cart_preparation_id
        ? {
            b2b_core_cart_draft: input.cart_preparation_id,
            b2b_source_cart_id: input.source_cart_id,
          }
        : {}),
    },
    // Native createOrder otherwise copies the selected Customer's email.
    // An unfinished draft keeps its transaction contact unset until supplied.
    email: "",
    promo_codes: input.promo_codes,
    shipping_methods: input.shipping_methods,
    locale: input.locale,
    no_notification: !!input.no_notification_order,
    status: OrderStatus.DRAFT,
    is_draft_order: true,
  };
}
const b2bPrepareCompanyDraft = createStep(
  "b2b-prepare-company-draft",
  async (input: CreateCompanyDraftOrderInput, { container }) =>
    new StepResponse(await prepareCompanyDraftInput(container, input)),
);
/** Extension refusals run after Core preparation and before native creation. */
const b2bValidateCompanyDraft = createStep(
  "b2b-validate-company-draft",
  async (
    input: { prepared: Record<string, any>; email?: string },
    { container },
  ) => {
    const purchase = backendPurchaseInput(
      "draft.create",
      input.prepared,
      input.email,
    );
    await validatePurchase(container, purchase);
    return new StepResponse(purchase);
  },
);
/** The draft carries its attribution and its bound durable placement. */
const b2bConfirmCompanyDraftOrigin = createStep(
  "b2b-confirm-company-draft-origin",
  async (input: { order_id: string; placement_id: string }, { container }) => {
    const svc = core(container);
    const [context] = await svc.listOrderContexts({ order_id: input.order_id });
    const [placement] = await svc.listOrderPlacements({
      id: input.placement_id,
    });
    if (!context || placement?.order_id !== input.order_id)
      throw new MedusaError(
        MedusaError.Types.UNEXPECTED_STATE,
        "Company draft attribution is missing",
      );
    return new StepResponse(input);
  },
);
export const createCompanyDraftOrderWorkflow = createWorkflow(
  { name: "b2b-create-company-draft-order", store: true },
  (input: CreateCompanyDraftOrderInput) => {
    const prepared = b2bPrepareCompanyDraft(input);
    const purchase = b2bValidateCompanyDraft({ prepared, email: input.email });
    // Single-handler native hook; use the extension registry to compose several.
    // Dedicated frozen snapshot: neither `input` nor `prepared` is exposed, and the
    // draft event below reads the step output, not this copy.
    const validateCompanyDraft = createHook("validateCompanyDraft", {
      purchase: transform({ purchase }, ({ purchase }) =>
        hookSnapshot(purchase),
      ),
    });
    // Durable origin before the native commit, as for Company orders.
    const placedInput = b2bOpenCompanyOrderPlacement(prepared);
    const order = createOrderWorkflow.runAsStep({
      input: placedInput as any,
    });
    const origin = b2bConfirmCompanyDraftOrigin(
      transform({ order, placedInput }, ({ order, placedInput }) => ({
        order_id: order.id,
        placement_id: placedInput.metadata.b2b_placement as string,
      })),
    );
    const appliedPromotions = b2bLinkAppliedDraftPromotionsWorkflow.runAsStep({
      input: transform({ origin }, ({ origin }) => ({
        order_id: origin.order_id,
      })),
    });
    // Workflow events are released by the event bus only after the workflow succeeds.
    emitEventStep({
      eventName: B2BEvents.DRAFT_ORDER_CREATED,
      data: transform(
        { order, purchase, appliedPromotions },
        ({ order, purchase }: { order: any; purchase: B2BPurchaseInput }) =>
          ({
            // One draft id is created once: the id-derived event_id is stable on redelivery.
            event_id: `${B2BEvents.DRAFT_ORDER_CREATED}:${order.id}`,
            schema_version: B2B_EVENT_SCHEMA_VERSION,
            occurred_at: new Date(order.created_at ?? Date.now()).toISOString(),
            company_id: purchase.company_id as string,
            resource: { type: "order", id: order.id },
            actor: purchase.actor,
            origin: purchase.origin,
            action: "created",
            order_id: order.id,
            customer_id: purchase.customer_id,
          }) satisfies B2BDraftOrderCreatedPayload,
      ),
    }).config({ name: "b2b-emit-draft-order-created" });
    return new WorkflowResponse(
      transform({ order, input }, ({ order, input }) => ({
        ...order,
        email: input.email ?? "",
      })),
      { hooks: [validateCompanyDraft] },
    );
  },
);

createCompanyDraftOrderWorkflow.hooks.validateCompanyDraft =
  protectedValidationHook(
    createCompanyDraftOrderWorkflow.hooks.validateCompanyDraft,
  );

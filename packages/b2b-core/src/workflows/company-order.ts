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
  useQueryGraphStep,
  confirmVariantInventoryWorkflow,
  reserveInventoryStep,
} from "@medusajs/medusa/core-flows";
import type { MedusaContainer } from "@medusajs/framework/types";
import {
  Modules,
  MedusaError,
  OrderWorkflowEvents,
  ReservationItemWorkflowEvents,
  EventPriority,
} from "@medusajs/framework/utils";
import { core, requireCompany, companyAddresses } from "../lib/context";
import { assertCheckoutContact } from "../lib/checkout-contact";
import { persistedNativeStep } from "./persisted-native-step";
import {
  backendPurchaseInput,
  hookSnapshot,
  validatePurchase,
} from "../lib/extension-runtime";

const createPersistedOrder = persistedNativeStep(createOrderWorkflow);
const confirmPersistedInventory = persistedNativeStep(
  confirmVariantInventoryWorkflow,
);

export type CreateCompanyOrderInput = {
  company_id: string;
  region_id: string;
  sales_channel_id: string;
  customer_id?: string;
  email?: string;
  shipping_phone?: string;
  items: { variant_id: string; quantity: number }[];
  shipping_address_id?: string;
  actor_id?: string;
  origin?: "admin" | "import" | "system";
};
export async function prepareCompanyOrderInput(
  container: MedusaContainer,
  input: CreateCompanyOrderInput,
) {
  const company = await core(container).retrieveCompany(input.company_id);
  if (company.status !== "active")
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      "Company must be active to create an order",
    );
  const region = await container
    .resolve(Modules.REGION)
    .retrieveRegion(input.region_id);
  if (region.currency_code !== company.currency_code)
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      "Company currency and region differ",
    );
  const customer = input.customer_id
    ? await container
        .resolve(Modules.CUSTOMER)
        .retrieveCustomer(input.customer_id)
    : null;
  if (customer) await requireCompany(container, company.id, customer.id);
  const addresses = await companyAddresses(
    container,
    company.id,
    input.shipping_address_id,
  );
  if (input.shipping_phone !== undefined)
    addresses.shipping_address.phone = input.shipping_phone;
  const context = {
    company_id: company.id,
    sales_channel_id: input.sales_channel_id,
    customer_id: customer?.id ?? null,
    origin: input.origin || "admin",
    actor_type:
      input.origin === "system" || input.origin === "import"
        ? "system"
        : "user",
    actor_id: input.actor_id ?? null,
  };
  return {
    region_id: region.id,
    sales_channel_id: input.sales_channel_id,
    currency_code: company.currency_code,
    customer_id: customer?.id,
    // Native create-order treats email as a Customer lookup/create key.
    // The hook applies the explicit transaction contact after native creation.
    email: undefined,
    items: input.items,
    ...addresses,
    metadata: { b2b_context: context },
    additional_data: { b2b: { ...context, contact_email: input.email ?? "" } },
  };
}
/** Names the Core placement in the native order input: the metadata keeps the
 * order hidden until attribution, the trusted hook input binds it. */
export function withOrderPlacement<
  T extends {
    metadata?: Record<string, unknown>;
    additional_data?: { b2b?: Record<string, unknown> };
  },
>(prepared: T, placementId: string) {
  return {
    ...prepared,
    metadata: { ...prepared.metadata, b2b_placement: placementId },
    additional_data: {
      ...prepared.additional_data,
      b2b: { ...prepared.additional_data?.b2b, placement_id: placementId },
    },
  };
}
/**
 * Durable Core origin written before the native order commit. Native creation
 * commits the order before its orderCreated hook attaches the attribution and
 * binds the placement; the live placement keeps the order out of the personal
 * segment before attribution and during any later compensation. Its own
 * compensation runs after the native order deletion.
 */
export const b2bOpenCompanyOrderPlacement = createStep(
  "b2b-open-company-order-placement",
  async (prepared: Record<string, any>, { container }) => {
    const context = prepared.metadata.b2b_context;
    const placement = await core(container).createOrderPlacements({
      company_id: context.company_id,
      customer_id: prepared.customer_id ?? null,
      origin: context.origin,
    });
    return new StepResponse(
      withOrderPlacement(prepared, placement.id),
      placement.id,
    );
  },
  async (placementId, { container }) => {
    if (placementId)
      await core(container).softDeleteOrderPlacements([placementId]);
  },
);
const b2bPrepareCompanyOrder = createStep(
  "b2b-prepare-company-order",
  async (input: CreateCompanyOrderInput, { container }) => {
    const prepared = await prepareCompanyOrderInput(container, input);
    assertCheckoutContact({ ...prepared, email: input.email });
    return new StepResponse(prepared);
  },
);
/** Extension refusals run after Core preparation (ACL, status, currency, addresses)
 * and before any native effect. Extensions can only refuse. */
const b2bValidateCompanyOrder = createStep(
  "b2b-validate-company-order",
  async (
    input: { prepared: Record<string, any>; email?: string },
    { container },
  ) => {
    const purchase = backendPurchaseInput(
      "order.create",
      input.prepared,
      input.email,
    );
    await validatePurchase(container, purchase);
    return new StepResponse(purchase);
  },
);
const b2bCompanyOrderPlacementEvent = createStep(
  "b2b-company-order-placement-event",
  async (input: { order_id: string; placement_id: string }, { container }) => {
    const svc = core(container);
    const [context] = await svc.listOrderContexts({
      order_id: input.order_id,
    });
    if (!context)
      throw new MedusaError(
        MedusaError.Types.UNEXPECTED_STATE,
        "Company order attribution is missing",
      );
    // The placement stays live: it is the durable origin of the order.
    const [placement] = await svc.listOrderPlacements({ id: input.placement_id });
    if (placement?.order_id !== input.order_id)
      throw new MedusaError(
        MedusaError.Types.UNEXPECTED_STATE,
        "Company order placement is not bound",
      );
    return new StepResponse({
      id: input.order_id,
      order_id: input.order_id,
      company_id: context.company_id,
      customer_id: context.customer_id,
      placed_by_actor_type: context.placed_by_actor_type,
      placed_by_actor_id: context.placed_by_actor_id,
      origin: context.origin,
    });
  },
);
/** Privileged backend orchestration. The HTTP adapter authenticates merchant users. */
export const createCompanyOrderWorkflow = createWorkflow(
  { name: "b2b-create-company-order", store: true },
  (input: CreateCompanyOrderInput) => {
    const prepared = b2bPrepareCompanyOrder(input);
    const purchase = b2bValidateCompanyOrder({ prepared, email: input.email });
    // Single-handler native hook; use the extension registry to compose several.
    // Dedicated frozen snapshot: neither `input` nor `prepared` is exposed.
    const validateCompanyOrder = createHook("validateCompanyOrder", {
      purchase: transform({ purchase }, ({ purchase }) => hookSnapshot(purchase)),
    });
    const placedInput = b2bOpenCompanyOrderPlacement(prepared);
    const order = createPersistedOrder(placedInput as any);
    const { data: inventoryOrder } = useQueryGraphStep({
      entity: "order",
      filters: { id: order.id },
      options: { isList: false },
      fields: [
        "id",
        "sales_channel_id",
        "items.id",
        "items.quantity",
        "items.variant_id",
        "items.variant.id",
        "items.variant.manage_inventory",
        "items.variant.allow_backorder",
        "items.variant.inventory_items.inventory_item_id",
        "items.variant.inventory_items.required_quantity",
        "items.variant.inventory_items.variant_id",
        "items.variant.inventory_items.inventory.location_levels.stocked_quantity",
        "items.variant.inventory_items.inventory.location_levels.reserved_quantity",
        "items.variant.inventory_items.inventory.location_levels.raw_stocked_quantity",
        "items.variant.inventory_items.inventory.location_levels.raw_reserved_quantity",
        "items.variant.inventory_items.inventory.location_levels.location_id",
        "items.variant.inventory_items.inventory.location_levels.stock_locations.id",
        "items.variant.inventory_items.inventory.location_levels.stock_locations.sales_channels.id",
      ],
    }).config({ name: "b2b-query-created-order-inventory", store: true });
    const inventoryInput = transform(
      { inventoryOrder },
      ({ inventoryOrder }: any) => ({
        sales_channel_id: inventoryOrder.sales_channel_id,
        variants: inventoryOrder.items
          .map((item: any) => item.variant)
          .filter(Boolean),
        items: inventoryOrder.items.map((item: any) => ({
          id: item.id,
          variant_id: item.variant_id,
          quantity: item.quantity,
        })),
      }),
    );
    const confirmed = confirmPersistedInventory(inventoryInput);
    const reservations = reserveInventoryStep(confirmed);
    const placed = b2bCompanyOrderPlacementEvent(
      transform({ order, reservations, placedInput }, ({ order, placedInput }) => ({
        order_id: order.id,
        placement_id: placedInput.metadata.b2b_placement,
      })),
    ).config({ store: true });
    emitEventStep({
      eventName: ReservationItemWorkflowEvents.CREATED,
      data: transform({ reservations, placed }, ({ reservations, placed }) =>
        reservations.map((reservation) => ({
          id: reservation.id,
          order_id: placed.order_id,
        })),
      ),
    }).config({ name: "b2b-emit-order-reservations" });
    emitEventStep({
      eventName: OrderWorkflowEvents.PLACED,
      data: { id: placed.order_id },
      options: { priority: EventPriority.CRITICAL },
    }).config({ name: "b2b-emit-native-order-placed" });
    return new WorkflowResponse(placed, { hooks: [validateCompanyOrder] });
  },
);

createCompanyOrderWorkflow.hooks.validateCompanyOrder = protectedValidationHook(
  createCompanyOrderWorkflow.hooks.validateCompanyOrder,
);

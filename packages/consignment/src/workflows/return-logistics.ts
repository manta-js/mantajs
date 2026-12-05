import { mapConsignmentLines } from "../lib/inventory-mapping";
import {
  createStep,
  createWorkflow,
  StepResponse,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk";
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils";
import ConsignmentService from "../modules/consignment/service";
import { queryReturns, readReturn } from "../lib/returns";
import {
  returnShippingOption,
  validateReturnShippingOption,
} from "../lib/return-shipping";
import { readStore } from "../lib/stores";
import {
  correlatedFulfillment,
  graph,
  invalidLogistics as invalid,
  nativeLevel,
  warehouses,
} from "../lib/logistics";
import { applyStockEffect } from "./stock-effects";
export type ReturnLogisticsInput = {
  id: string;
  action: "prepare" | "ship" | "receive";
  actor_id: string;
  target_location_id?: string;
};
async function reservations(container: any, key: string) {
  return graph(
    container,
    "reservation",
    ["id", "inventory_item_id", "location_id", "quantity", "external_id"],
    { external_id: key },
  );
}
async function validateFulfillment(f: any, plan: any, key: string) {
  if (
    f.canceled_at ||
    !f.packed_at ||
    f.location_id !== plan.source.id ||
    f.provider_id !== "manual_manual" ||
    f.metadata?.consignment_operation !== key
  )
    throw invalid("Native shipment conflicts with the prepared operation");
  const expected = plan.lines
    .map((l: any) => [l.inventory_item_id, l.quantity, l.sku, l.title])
    .sort();
  const actual = f.items
    .map((l: any) => [l.inventory_item_id, Number(l.quantity), l.sku, l.title])
    .sort();
  if (JSON.stringify(actual) !== JSON.stringify(expected))
    throw invalid(
      "Native shipment items no longer match the frozen composition",
    );
}
const consignmentReturnLogisticsStep = createStep(
  "consignment-return-logistics",
  async (input: ReturnLogisticsInput, { container }) => {
    const result = await container.resolve(Modules.LOCKING).execute(
      `consignment:return:${input.id}`,
      async () => {
        const service = container.resolve<ConsignmentService>("consignment");
        const [merchant] = await graph(container, "user", ["id"], {
          id: input.actor_id,
        });
        if (!merchant) throw invalid("A merchant user is required");
        const [record] = await queryReturns(container, { id: input.id });
        if (!record) throw invalid("Return not found");
        const store = await readStore(container, record.stock_location_id);
        const frozen: any = record.snapshot;
        if (
          store.company.id !== record.company_id ||
          frozen.company.id !== store.company.id
        )
          throw invalid("Store company no longer matches the accepted partner");
        let [operation] = await service.listLogisticsOperations({
          return_id: record.id,
        });
        if (!operation && input.action !== "prepare")
          throw invalid(
            "Prepare the return before shipping or confirming receipt",
          );
        const key = `consignment:return:${record.id}`;
        let plan: any = operation?.plan;
        if (
          operation &&
          input.target_location_id &&
          input.target_location_id !== plan.target.id
        )
          throw invalid(
            "This return was already prepared for another warehouse",
          );
        if (!operation) {
          const choices = await warehouses(container);
          const targetId =
            input.target_location_id || choices.default_source_id;
          const warehouse = choices.warehouses.find(
            (l: any) => l.id === targetId,
          );
          if (!warehouse || warehouse.id === store.id)
            throw invalid(
              "Choose an eligible destination warehouse, distinct from the consignment store",
            );
          const [target] = await graph(
            container,
            "stock_location",
            ["id", "name", "address.*"],
            { id: warehouse.id },
          );
          if (!target?.address?.address_1 || !target.address.country_code)
            throw invalid(
              "Configure a native delivery address for the destination warehouse before preparation",
            );
          const providers = await graph(
            container,
            "fulfillment_provider",
            ["id", "is_enabled"],
            { id: "manual_manual" },
          );
          if (!providers[0]?.is_enabled)
            throw invalid(
              "The native manual fulfillment provider must be enabled before preparation",
            );
          const options = await container
            .resolve(Modules.FULFILLMENT)
            .retrieveFulfillmentOptions("manual_manual");
          if (
            !options.some(
              (o: any) =>
                o.id === "manual-fulfillment-return" && o.is_return === true,
            )
          )
            throw invalid("Native manual fulfillment is unavailable");
          const lines = await mapConsignmentLines(container, frozen.lines);
          const {
            id: addressId,
            created_at,
            updated_at,
            deleted_at,
            ...address
          } = target.address;
          plan = {
            source: { id: store.id, name: store.name },
            target: { id: target.id, name: target.name },
            company_id: store.company.id,
            address,
            lines,
          };
        }
        return container.resolve(Modules.LOCKING).execute(
          plan.lines.map((l: any) => l.inventory_item_id).sort(),
          async () => {
            const inventory = container.resolve(Modules.INVENTORY);
            const fulfillment = container.resolve(Modules.FULFILLMENT);
            if (!operation) {
              // ALL availability and target prerequisites before the first reservation.
              for (const line of plan.lines) {
                const source = await nativeLevel(
                  container,
                  line.inventory_item_id,
                  plan.source.id,
                );
                await nativeLevel(
                  container,
                  line.inventory_item_id,
                  plan.target.id,
                );
                if (
                  Number(source.stocked_quantity) -
                    Number(source.reserved_quantity) <
                  line.quantity
                )
                  throw invalid(
                    "Insufficient available inventory at the source store",
                  );
              }
              operation = await service.createLogisticsOperations({
                operation_key: key,
                return_id: record.id,
                actor_id: input.actor_id,
                plan,
              });
            }
            const eligible = await warehouses(container);
            if (
              !eligible.warehouses.some((w: any) => w.id === plan.target.id) ||
              plan.source.id === plan.target.id
            )
              throw invalid(
                "The prepared destination is no longer an eligible warehouse",
              );
            let f = await correlatedFulfillment(container, plan.source.id, key);
            if (f) {
              await validateFulfillment(f, plan, key);
              await validateReturnShippingOption(
                container,
                f.shipping_option_id,
              );
              for (const line of plan.lines) {
                if (f.shipped_at) {
                  const [effect] = await service.listStockEffects({
                    effect_key: `${key}:ship:${line.inventory_item_id}`,
                  });
                  if (
                    !effect?.applied ||
                    (
                      await reservations(
                        container,
                        `${key}:reserve:${line.inventory_item_id}`,
                      )
                    ).length
                  )
                    throw invalid(
                      "Native shipment was changed outside this operation. Reconcile its stock effects before continuing.",
                    );
                }
                if (f.delivered_at) {
                  const [effect] = await service.listStockEffects({
                    effect_key: `${key}:receive:${line.inventory_item_id}`,
                  });
                  if (!f.shipped_at || !effect?.applied)
                    throw invalid(
                      "Native receipt was changed outside this operation. Reconcile its stock effects before continuing.",
                    );
                }
              }
            }
            if (input.action === "prepare") {
              if (!f) {
                const pending = [] as { line: any; external: string }[];
                // Check EVERY existing/missing reservation before creating any of them,
                // including retries of interrupted multi-line preparation.
                for (const line of plan.lines) {
                  const external = `${key}:reserve:${line.inventory_item_id}`;
                  const existing = await reservations(container, external);
                  if (existing.length > 1)
                    throw invalid(
                      "Duplicate native reservations require reconciliation",
                    );
                  if (existing[0]) {
                    if (
                      existing[0].inventory_item_id !==
                        line.inventory_item_id ||
                      existing[0].location_id !== plan.source.id ||
                      Number(existing[0].quantity) !== line.quantity
                    )
                      throw invalid(
                        "Native reservation conflicts with frozen content",
                      );
                  } else {
                    const level = await nativeLevel(
                      container,
                      line.inventory_item_id,
                      plan.source.id,
                    );
                    if (
                      Number(level.stocked_quantity) -
                        Number(level.reserved_quantity) <
                      line.quantity
                    )
                      throw invalid(
                        "Insufficient available inventory at the source store",
                      );
                    pending.push({ line, external });
                  }
                }
                for (const { line, external } of pending)
                  await inventory.createReservationItems({
                    inventory_item_id: line.inventory_item_id,
                    location_id: plan.source.id,
                    quantity: line.quantity,
                    external_id: external,
                    created_by: operation.actor_id,
                    allow_backorder: false,
                    description: "Consignment return preparation",
                  });
                const option = await returnShippingOption(container);
                f = await fulfillment.createReturnFulfillment({
                  shipping_option_id: option.id,
                  location_id: plan.source.id,
                  provider_id: "manual_manual",
                  packed_at: new Date(),
                  created_by: operation.actor_id,
                  delivery_address: plan.address,
                  metadata: {
                    consignment_operation: key,
                    target_location_id: plan.target.id,
                  },
                  items: plan.lines.map((l: any) => ({
                    title: l.title,
                    sku: l.sku,
                    barcode: l.barcode,
                    quantity: l.quantity,
                    inventory_item_id: l.inventory_item_id,
                  })),
                });
                f = await correlatedFulfillment(container, plan.source.id, key);
                if (!f) throw invalid("Native shipment could not be re-read");
                await validateFulfillment(f, plan, key);
                await validateReturnShippingOption(
                  container,
                  f.shipping_option_id,
                );
              }
              const linked = (
                await queryReturns(container, { id: record.id })
              )[0].fulfillment;
              if (linked && linked.id !== f.id)
                throw invalid("A different native shipment is already linked");
              if (!linked)
                await container.resolve(ContainerRegistrationKeys.LINK).create({
                  consignment: { consignment_return_id: record.id },
                  [Modules.FULFILLMENT]: { fulfillment_id: f.id },
                });
            } else {
              if (!f) throw invalid("Complete preparation before shipping");
              const linked = (
                await queryReturns(container, { id: record.id })
              )[0].fulfillment;
              if (linked?.id !== f.id)
                throw invalid("Complete preparation before shipping");
              if (input.action === "receive" && !f.shipped_at)
                throw invalid("Ship the return before confirming receipt");
              if (input.action === "ship" && !f.shipped_at) {
                const shipping = [] as { line: any; reserved: any[] }[];
                for (const line of plan.lines) {
                  const reserved = await reservations(
                    container,
                    `${key}:reserve:${line.inventory_item_id}`,
                  );
                  const [effect] = await service.listStockEffects({
                    effect_key: `${key}:ship:${line.inventory_item_id}`,
                  });
                  if (
                    reserved.length > 1 ||
                    (!reserved.length && !effect?.applied)
                  )
                    throw invalid(
                      "The prepared reservation is missing; reconcile before shipping",
                    );
                  if (
                    reserved[0] &&
                    (reserved[0].location_id !== plan.source.id ||
                      reserved[0].inventory_item_id !==
                        line.inventory_item_id ||
                      Number(reserved[0].quantity) !== line.quantity)
                  )
                    throw invalid(
                      "The prepared reservation was changed; reconcile before shipping",
                    );
                  if (!effect) {
                    const level = await nativeLevel(
                      container,
                      line.inventory_item_id,
                      plan.source.id,
                    );
                    if (
                      Number(level.stocked_quantity) -
                        Number(level.reserved_quantity) +
                        line.quantity <
                      line.quantity
                    )
                      throw invalid(
                        "Insufficient available inventory at the source store",
                      );
                  }
                  shipping.push({ line, reserved });
                }
                for (const { line, reserved } of shipping) {
                  await applyStockEffect(container, service, {
                    key: `${key}:ship:${line.inventory_item_id}`,
                    operation_id: operation.id,
                    item: line.inventory_item_id,
                    location: plan.source.id,
                    delta: -line.quantity,
                    reservedAllowance: reserved.length ? line.quantity : 0,
                  });
                  if (reserved.length)
                    await inventory.deleteReservationItems(
                      reserved.map((r: any) => r.id),
                    );
                }
                await fulfillment.updateFulfillment(f.id, {
                  shipped_at: new Date(),
                  metadata: {
                    ...f.metadata,
                    consignment_shipped_by: input.actor_id,
                  },
                });
              }
              if (input.action === "receive" && !f.delivered_at) {
                for (const line of plan.lines)
                  await applyStockEffect(container, service, {
                    key: `${key}:receive:${line.inventory_item_id}`,
                    operation_id: operation.id,
                    item: line.inventory_item_id,
                    location: plan.target.id,
                    delta: line.quantity,
                  });
                await fulfillment.updateFulfillment(f.id, {
                  delivered_at: new Date(),
                  metadata: {
                    ...f.metadata,
                    consignment_received_by: input.actor_id,
                  },
                });
              }
            }
            return readReturn(container, record.id);
          },
          { timeout: 30 },
        );
      },
      { timeout: 30 },
    );
    return new StepResponse(result);
  },
);
export const consignmentReturnLogisticsWorkflow = createWorkflow(
  "consignment-return-logistics",
  function (input: ReturnLogisticsInput) {
    return new WorkflowResponse(consignmentReturnLogisticsStep(input));
  },
);

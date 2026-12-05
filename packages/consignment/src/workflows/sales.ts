import type { ConfirmVariantInventoryWorkflowInputDTO } from "@medusajs/framework/types";
import { createHash } from "node:crypto";
import {
  createStep,
  createWorkflow,
  StepResponse,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk";
import {
  ContainerRegistrationKeys,
  MedusaError,
  Modules,
} from "@medusajs/framework/utils";
import { createOrderWorkflow } from "@medusajs/medusa/core-flows";
import ConsignmentService from "../modules/consignment/service";
import { CreateSalesSchema } from "../lib/sales-input";
import { readStore } from "../lib/stores";
import { actorName } from "../lib/requests";
import {
  graph,
  invalidLogistics as invalid,
  nativeLevel,
} from "../lib/logistics";
import { mapConsignmentLines } from "../lib/inventory-mapping";
import {
  assertSalesPeriodAfterValidatedCounts,
  correlatedSalesOrder,
  querySales,
  readSales,
} from "../lib/sales";
import { applyStockEffect } from "./stock-effects";
import { recordSalesDelivery } from "./sales-delivery";
// The installed confirmation DTO declares this per-item override. The older
// Order module creation DTO omits it; native createOrderWorkflow passes input
// items to confirmation before building its persisted Order items.
type StoreCheckedOrderItem = Pick<
  ConfirmVariantInventoryWorkflowInputDTO["items"][number],
  "variant_id" | "quantity" | "allow_backorder"
>;
type CreateInput = CreateSalesSchema & { actor_id: string };
async function merchant(container: any, id: string) {
  const [u] = await graph(
    container,
    "user",
    ["id", "first_name", "last_name"],
    { id },
  );
  if (!u) throw invalid("A merchant user is required");
  return { id, name: actorName(u) };
}
const consignmentCreateSalesStep = createStep(
  "consignment-create-sales",
  async (input: CreateInput, { container }) => {
    const { actor_id, ...data } = input;
    const parsed = CreateSalesSchema.safeParse(data);
    if (!parsed.success) throw invalid("Invalid sales period or lines");
    const result = await container.resolve(Modules.LOCKING).execute(
      `consignment:sales-key:${input.operation_key}`,
      async () => {
        const service = container.resolve<ConsignmentService>("consignment"),
          declarant = await merchant(container, actor_id);
        const store = await readStore(container, input.stock_location_id);
        const fingerprint = createHash("sha256")
          .update(
            JSON.stringify({
              ...parsed.data,
              lines: input.lines
                .slice()
                .sort((a, b) => a.variant_id.localeCompare(b.variant_id)),
              company_id: store.company.id,
              actor_id,
            }),
          )
          .digest("hex");
        const [existing] = await service.listConsignmentSalesReports({
          operation_key: input.operation_key,
        });
        if (existing) {
          if (existing.fingerprint !== fingerprint)
            throw new MedusaError(
              MedusaError.Types.CONFLICT,
              "This sales key has different content",
            );
          return readSales(container, existing.id);
        }
        return container.resolve(Modules.LOCKING).execute(
          `consignment:store:${store.id}`,
          async () => {
            const lines = await mapConsignmentLines(container, input.lines);
            await assertSalesPeriodAfterValidatedCounts(
              container,
              store.id,
              new Date(input.period_start),
            );
            const created = await service.createSalesReportWithLines({
              operation_key: input.operation_key,
              fingerprint,
              stock_location_id: store.id,
              company_id: store.company.id,
              declarant_id: actor_id,
              period_start: new Date(input.period_start),
              period_end: new Date(input.period_end),
              declared_at: new Date(),
              snapshot: {
                company: store.company,
                store: { id: store.id, name: store.name },
                declarant,
                lines: lines.map(
                  ({ variant_id, product, variant, quantity }) => ({
                    variant_id,
                    product,
                    variant,
                    quantity,
                  }),
                ),
              },
              lines: input.lines.map((l, position) => ({ ...l, position })),
            });
            return readSales(container, created.id);
          },
          { timeout: 30 },
        );
      },
      { timeout: 30 },
    );
    return new StepResponse(result);
  },
);
const consignmentCreateSalesWorkflow = createWorkflow(
  "consignment-create-sales",
  function (input: CreateInput) {
    return new WorkflowResponse(consignmentCreateSalesStep(input));
  },
);
const consignmentValidateSalesStep = createStep(
  "consignment-validate-sales",
  async (input: { id: string; actor_id: string }, { container }) => {
    const result = await container.resolve(Modules.LOCKING).execute(
      `consignment:sales:${input.id}`,
      async () => {
        const service = container.resolve<ConsignmentService>("consignment");
        await merchant(container, input.actor_id);
        const [r] = await querySales(container, { id: input.id });
        if (!r) throw invalid("Sales report not found");
        return container.resolve(Modules.LOCKING).execute(
          `consignment:store:${r.stock_location_id}`,
          async () => {
            const store = await readStore(container, r.stock_location_id);
            if (store.company.id !== r.company_id)
              throw invalid(
                "Store company no longer matches this sales report",
              );
            const key = `consignment:sales:${r.operation_key}`;
            let order = await correlatedSalesOrder(container, key);
            // Resolve processed replay before stock availability and the future count guard.
            if (r.status === "validated") {
              if (!order || r.order?.id !== order.id)
                throw invalid(
                  "The validated report's native Order link requires reconciliation",
                );
              await recordSalesDelivery(container, r, order.id, input.actor_id);
              return readSales(container, r.id);
            }
            if (!order)
              await assertSalesPeriodAfterValidatedCounts(
                container,
                store.id,
                new Date(r.period_start),
              );
            let plan: any = r.plan;
            if (!plan) {
              const lines = await mapConsignmentLines(
                container,
                r.snapshot.lines,
              );
              const [nativeStore] = await graph(container, "store", [
                "default_sales_channel_id",
              ]);
              const regions = await graph(
                container,
                "region",
                ["id", "currency_code"],
                { currency_code: "eur" },
              );
              if (
                regions.length !== 1 ||
                !nativeStore?.default_sales_channel_id
              )
                throw invalid(
                  "Configure one EUR region and a default native sales channel",
                );
              plan = {
                lines,
                region_id: regions[0].id,
                sales_channel_id: nativeStore.default_sales_channel_id,
                currency_code: "eur",
              };
              await service.updateConsignmentSalesReports({ id: r.id, plan });
            }
            return container.resolve(Modules.LOCKING).execute(
              plan.lines.map((l: any) => l.inventory_item_id).sort(),
              async () => {
                // Check ALL unapplied lines before creating an Order or beginning any debit.
                // Existing receipts/intents recover through applyStockEffect before a new check.
                for (const l of plan.lines) {
                  const [effect] = await service.listStockEffects({
                    effect_key: `${key}:sale:${l.inventory_item_id}`,
                  });
                  if (effect && order) continue;
                  const level = await nativeLevel(
                    container,
                    l.inventory_item_id,
                    store.id,
                  );
                  if (
                    Number(level.stocked_quantity) -
                      Number(level.reserved_quantity) <
                    l.quantity
                  )
                    throw invalid(
                      "Insufficient available inventory at the consignment store",
                    );
                }
                if (!order) {
                  // Installed 2.22.1 public input has metadata, no external_id. No client price,
                  // fake customer, payment, reservations or fulfillment. Native Pricing owns totals.
                  // Only after ALL strict store checks above: this records already-sold store
                  // units, independently of online warehouses. Do not change catalog backorders
                  // or web associations; the store debit/receipts remain strict under item locks.
                  const { result } = await createOrderWorkflow(container).run({
                    input: {
                      region_id: plan.region_id,
                      sales_channel_id: plan.sales_channel_id,
                      currency_code: plan.currency_code,
                      status: "pending",
                      no_notification: true,
                      items: plan.lines.map(
                        (l: any): StoreCheckedOrderItem => ({
                          variant_id: l.variant_id,
                          quantity: l.quantity,
                          allow_backorder: true,
                        }),
                      ),
                      metadata: { consignment_sales_operation: key },
                    },
                  });
                  order = await correlatedSalesOrder(container, key);
                  if (!order || order.id !== result.id)
                    throw invalid("Native Order could not be recovered");
                }
                if (
                  order.currency_code !== plan.currency_code ||
                  order.status !== "pending" ||
                  order.items.length !== plan.lines.length ||
                  plan.lines.some(
                    (l: any) =>
                      !order.items.some(
                        (i: any) =>
                          i.variant_id === l.variant_id &&
                          Number(i.quantity) === l.quantity,
                      ),
                  )
                )
                  throw invalid(
                    "Native Order content changed; reconcile before continuing",
                  );
                if (r.order && r.order.id !== order.id)
                  throw invalid("A different Order is already linked");
                if (!r.order)
                  await container
                    .resolve(ContainerRegistrationKeys.LINK)
                    .create({
                      consignment: { consignment_sales_report_id: r.id },
                      [Modules.ORDER]: { order_id: order.id },
                    });
                for (const l of plan.lines)
                  await applyStockEffect(container, service, {
                    key: `${key}:sale:${l.inventory_item_id}`,
                    operation_id: r.id,
                    item: l.inventory_item_id,
                    location: store.id,
                    delta: -l.quantity,
                  });
                await recordSalesDelivery(
                  container,
                  { ...r, plan },
                  order.id,
                  input.actor_id,
                );
                await service.updateConsignmentSalesReports({
                  id: r.id,
                  status: "validated",
                  validated_at: new Date(),
                });
                return readSales(container, r.id);
              },
              { timeout: 30 },
            );
          },
          { timeout: 30 },
        );
      },
      { timeout: 30 },
    );
    return new StepResponse(result);
  },
);
const consignmentValidateSalesWorkflow = createWorkflow(
  "consignment-validate-sales",
  function (input: { id: string; actor_id: string }) {
    return new WorkflowResponse(consignmentValidateSalesStep(input));
  },
);

export { consignmentCreateSalesWorkflow as createSalesReportWorkflow };

export { consignmentValidateSalesWorkflow as validateSalesReportWorkflow };

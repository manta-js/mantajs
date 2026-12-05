import { createHash } from "node:crypto";
import {
  createStep,
  createWorkflow,
  StepResponse,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk";
import { MedusaError, Modules } from "@medusajs/framework/utils";
import ConsignmentService from "../modules/consignment/service";
import { CreateCountSchema, ExplainCountSchema } from "../lib/count-input";
import {
  graph,
  nativeLevel,
  invalidLogistics as invalid,
} from "../lib/logistics";
import { readStore } from "../lib/stores";
import { actorName } from "../lib/requests";
import { mapConsignmentLines } from "../lib/inventory-mapping";
import { assertCountable, queryCounts, readCount } from "../lib/counts";
import { applyStockEffect, inventoryFingerprint } from "./stock-effects";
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
const conflict = (message: string) =>
  new MedusaError(MedusaError.Types.CONFLICT, message);
const consignmentCreateCountStep = createStep(
  "consignment-create-count",
  async (input: CreateCountSchema & { actor_id: string }, { container }) => {
    const { actor_id, ...body } = input;
    const parsed = CreateCountSchema.safeParse(body);
    if (
      !parsed.success ||
      new Set(input.lines.map((l) => l.variant_id)).size !== input.lines.length
    )
      throw invalid("Choose distinct variants and nonnegative whole counts");
    const result = await container.resolve(Modules.LOCKING).execute(
      `consignment:count-key:${input.operation_key}`,
      async () => {
        const service = container.resolve<ConsignmentService>("consignment"),
          creator = await merchant(container, actor_id),
          store = await readStore(container, input.stock_location_id);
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
        const [existing] = await service.listConsignmentStockCounts({
          operation_key: input.operation_key,
        });
        if (existing) {
          if (existing.fingerprint !== fingerprint)
            throw conflict("This count key has different content");
          return readCount(container, existing.id);
        }
        return container.resolve(Modules.LOCKING).execute(
          `consignment:store:${store.id}`,
          async () => {
            const mapped = await mapConsignmentLines(
              container,
              input.lines.map((l) => ({ ...l, quantity: 1 })),
            );
            return container.resolve(Modules.LOCKING).execute(
              mapped.map((l) => l.inventory_item_id).sort(),
              async () => {
                await assertCountable(container, store.id);
                const lines: any[] = [];
                for (const [position, l] of mapped.entries()) {
                  const level = await nativeLevel(
                      container,
                      l.inventory_item_id,
                      store.id,
                    ),
                    expected = Number(level.stocked_quantity);
                  if (
                    !Number.isSafeInteger(expected) ||
                    expected < 0 ||
                    Number(level.reserved_quantity) < 0 ||
                    expected < Number(level.reserved_quantity)
                  )
                    throw invalid(
                      "Native inventory has invalid stock or reservations",
                    );
                  lines.push({
                    variant_id: l.variant_id,
                    inventory_item_id: l.inventory_item_id,
                    expected,
                    counted: l.counted,
                    variance: l.counted - expected,
                    position,
                    inventory_snapshot: inventoryFingerprint(level),
                  });
                }
                const counted_at = new Date();
                const created = await service.createCountWithLines({
                  operation_key: input.operation_key,
                  fingerprint,
                  company_id: store.company.id,
                  stock_location_id: store.id,
                  creator_id: actor_id,
                  counted_at,
                  snapshot: {
                    company: store.company,
                    store: { id: store.id, name: store.name },
                    creator,
                    lines: lines.map((l, i) => ({
                      variant_id: l.variant_id,
                      product: mapped[i].product,
                      variant: mapped[i].variant,
                      expected: l.expected,
                      counted: l.counted,
                      variance: l.variance,
                    })),
                  },
                  lines,
                });
                return readCount(container, created.id);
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
const consignmentCreateCountWorkflow = createWorkflow(
  "consignment-create-count",
  function (input: CreateCountSchema & { actor_id: string }) {
    return new WorkflowResponse(consignmentCreateCountStep(input));
  },
);
type ActionInput = { id: string; actor_id: string };
const consignmentValidateCountStep = createStep(
  "consignment-validate-count",
  async (input: ActionInput, { container }) => {
    const result = await container.resolve(Modules.LOCKING).execute(
      `consignment:count:${input.id}`,
      async () => {
        const service = container.resolve<ConsignmentService>("consignment"),
          actor = await merchant(container, input.actor_id);
        const [r] = await queryCounts(container, { id: input.id });
        if (!r) throw invalid("Stock count not found");
        return container.resolve(Modules.LOCKING).execute(
          `consignment:store:${r.stock_location_id}`,
          async () => {
            const store = await readStore(container, r.stock_location_id);
            if (store.company.id !== r.company_id)
              throw invalid("Store company no longer matches this count");
            if (r.validated_at) return readCount(container, r.id);
            if (r.status !== "draft")
              throw invalid("Only a draft count can be validated");
            return container.resolve(Modules.LOCKING).execute(
              r.lines.map((l: any) => l.inventory_item_id).sort(),
              async () => {
                await assertCountable(container, store.id, r.id);
                // Preflight every line before any new effect. A durable own receipt takes
                // precedence over stale-snapshot detection on a partially completed retry.
                for (const l of r.lines) {
                  const key = `consignment:count:${r.id}:${l.inventory_item_id}`;
                  const [effect] = await service.listStockEffects({
                    effect_key: key,
                  });
                  const level = await nativeLevel(
                    container,
                    l.inventory_item_id,
                    store.id,
                  );
                  if (
                    effect?.applied ||
                    (effect &&
                      level.metadata?.consignment_effects?.[key] === effect.id)
                  )
                    continue;
                  if (inventoryFingerprint(level) !== l.inventory_snapshot)
                    throw conflict(
                      "Inventory changed since this count snapshot. Create a new count; no stock was overwritten.",
                    );
                  if (
                    Number(level.reserved_quantity) < 0 ||
                    l.counted < Number(level.reserved_quantity)
                  )
                    throw invalid(
                      "Counted stock cannot be below native reservations",
                    );
                }
                if (!r.validation_started_at)
                  await service.updateConsignmentStockCounts({
                    id: r.id,
                    validation_started_at: new Date(),
                  });
                for (const l of r.lines)
                  await applyStockEffect(container, service, {
                    key: `consignment:count:${r.id}:${l.inventory_item_id}`,
                    operation_id: r.id,
                    item: l.inventory_item_id,
                    location: store.id,
                    delta: l.variance,
                  });
                await service.updateConsignmentStockCounts({
                  id: r.id,
                  validated_at: new Date(),
                  validation_actor: actor,
                  status: r.lines.some((l: any) => l.variance !== 0)
                    ? "to_reconcile"
                    : "resolved",
                });
                return readCount(container, r.id);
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
const consignmentValidateCountWorkflow = createWorkflow(
  "consignment-validate-count",
  function (input: ActionInput) {
    return new WorkflowResponse(consignmentValidateCountStep(input));
  },
);
const consignmentExplainCountStep = createStep(
  "consignment-explain-count",
  async (input: ActionInput & ExplainCountSchema, { container }) => {
    const parsed = ExplainCountSchema.safeParse({ reason: input.reason });
    if (!parsed.success)
      throw invalid("Enter an explicit human variance reason");
    const result = await container.resolve(Modules.LOCKING).execute(
      `consignment:count:${input.id}`,
      async () => {
        const service = container.resolve<ConsignmentService>("consignment"),
          actor = await merchant(container, input.actor_id);
        const [r] = await queryCounts(container, { id: input.id });
        if (!r) throw invalid("Stock count not found");
        const store = await readStore(container, r.stock_location_id);
        if (store.company.id !== r.company_id)
          throw invalid("Store company no longer matches this count");
        if (r.explanation) {
          if (
            r.explanation.reason !== parsed.data.reason ||
            r.explanation.actor.id !== actor.id
          )
            throw conflict("The original variance explanation is immutable");
          return readCount(container, r.id);
        }
        if (r.status !== "to_reconcile" || !r.validated_at)
          throw invalid(
            "Only a validated count with variance can be explained",
          );
        await service.updateConsignmentStockCounts({
          id: r.id,
          status: "resolved",
          explanation: {
            reason: parsed.data.reason,
            actor,
            date: new Date().toISOString(),
          },
        });
        return readCount(container, r.id);
      },
      { timeout: 30 },
    );
    return new StepResponse(result);
  },
);
const consignmentExplainCountWorkflow = createWorkflow(
  "consignment-explain-count",
  function (input: ActionInput & ExplainCountSchema) {
    return new WorkflowResponse(consignmentExplainCountStep(input));
  },
);

export { consignmentCreateCountWorkflow as createStockCountWorkflow };

export { consignmentValidateCountWorkflow as validateStockCountWorkflow };

export { consignmentExplainCountWorkflow as explainStockCountWorkflow };

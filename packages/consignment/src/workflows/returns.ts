import { createHash } from "node:crypto";
import {
  createStep,
  createWorkflow,
  StepResponse,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk";
import { Modules } from "@medusajs/framework/utils";
import ConsignmentService from "../modules/consignment/service";
import { CreateRequestSchema } from "../lib/request-input";
import { readStore } from "../lib/stores";
import {
  graph,
  nativeLevel,
  invalidLogistics as invalid,
} from "../lib/logistics";
import { mapConsignmentLines } from "../lib/inventory-mapping";
import { actorName } from "../lib/requests";
import { readReturn } from "../lib/returns";
import type { CreateInput } from "./requests";
const consignmentCreateReturnStep = createStep(
  "consignment-create-return",
  async (input: CreateInput, { container }) => {
    const parsed = CreateRequestSchema.safeParse({
      stock_location_id: input.stock_location_id,
      operation_key: input.operation_key,
      lines: input.lines,
    });
    if (
      !parsed.success ||
      new Set(input.lines.map((l) => l.variant_id)).size !== input.lines.length
    )
      throw invalid("Choose distinct variants and positive integer quantities");
    const result = await container.resolve(Modules.LOCKING).execute(
      `consignment:return:create:${input.operation_key}`,
      async () => {
        const service = container.resolve<ConsignmentService>("consignment");
        const [actor] = await graph(
          container,
          "user",
          ["id", "first_name", "last_name"],
          { id: input.actor_id },
        );
        if (!actor) throw invalid("A merchant user is required");
        const store = await readStore(container, input.stock_location_id);
        const fingerprint = createHash("sha256")
          .update(
            JSON.stringify({
              store: store.id,
              company: store.company.id,
              actor: actor.id,
              lines: input.lines
                .slice()
                .sort((a, b) => a.variant_id.localeCompare(b.variant_id)),
            }),
          )
          .digest("hex");
        const [existing] = await service.listConsignmentReturns({
          operation_key: input.operation_key,
        });
        if (existing) {
          if (existing.fingerprint !== fingerprint)
            throw invalid("This return key has different content");
          return readReturn(container, existing.id);
        }
        const lines = await mapConsignmentLines(container, input.lines);
        return container.resolve(Modules.LOCKING).execute(
          lines.map((l) => l.inventory_item_id).sort(),
          async () => {
            for (const l of lines) {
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
                throw invalid("Return quantity exceeds available store stock");
            }
            const snapshot = {
              company: store.company,
              store: { id: store.id, name: store.name },
              creator: { name: actorName(actor) },
              lines: lines.map(
                ({ variant_id, product, variant, quantity }) => ({
                  variant_id,
                  product,
                  variant,
                  quantity,
                }),
              ),
            };
            const created = await service.createReturnWithLines({
              operation_key: input.operation_key,
              fingerprint,
              stock_location_id: store.id,
              company_id: store.company.id,
              creator_id: actor.id,
              snapshot,
              lines: input.lines.map((l, position) => ({ ...l, position })),
            });
            return readReturn(container, created.id);
          },
          { timeout: 30 },
        );
      },
      { timeout: 30 },
    );
    return new StepResponse(result);
  },
);
const consignmentCreateReturnWorkflow = createWorkflow(
  "consignment-create-return",
  function (input: CreateInput) {
    return new WorkflowResponse(consignmentCreateReturnStep(input));
  },
);

export { consignmentCreateReturnWorkflow as createReturnWorkflow };

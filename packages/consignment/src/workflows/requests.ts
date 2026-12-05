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
import ConsignmentService from "../modules/consignment/service";
import { readStore } from "../lib/stores";
import { actorName, queryRequests, readRequest } from "../lib/requests";
import { CreateRequestSchema } from "../lib/request-input";
export type CreateInput = {
  stock_location_id: string;
  operation_key: string;
  lines: { variant_id: string; quantity: number }[];
  actor_id: string;
};
export type ActionInput = {
  id: string;
  action: "submit" | "approve" | "reject" | "cancel";
  actor_id: string;
  reason?: string;
};
const invalid = (message: string) =>
  new MedusaError(MedusaError.Types.INVALID_DATA, message);
async function actor(container: any, id: string) {
  const { data } = await container
    .resolve(ContainerRegistrationKeys.QUERY)
    .graph({
      entity: "user",
      fields: ["id", "first_name", "last_name"],
      filters: { id },
    });
  if (!data[0])
    throw new MedusaError(
      MedusaError.Types.NOT_ALLOWED,
      "A merchant user is required",
    );
  return { id, name: actorName(data[0]) };
}
async function validateLines(
  container: any,
  lines: { variant_id: string; quantity: number }[],
) {
  if (
    !lines.length ||
    new Set(lines.map((l) => l.variant_id)).size !== lines.length
  )
    throw invalid("Choose distinct variants");
  for (const l of lines)
    if (!Number.isSafeInteger(l.quantity) || l.quantity <= 0)
      throw invalid("Quantity must be a positive integer");
  const { data } = await container
    .resolve(ContainerRegistrationKeys.QUERY)
    .graph({
      entity: "variant",
      fields: ["id"],
      filters: { id: lines.map((l) => l.variant_id) },
    });
  if (data.length !== lines.length) throw invalid("Every variant must exist");
}
const consignmentCreateRequestStep = createStep(
  "consignment-create-request",
  async (input: CreateInput, { container }) => {
    const parsed = CreateRequestSchema.safeParse({
      stock_location_id: input.stock_location_id,
      operation_key: input.operation_key,
      lines: input.lines,
    });
    if (!parsed.success) throw invalid("Invalid request content");
    const result = await container.resolve(Modules.LOCKING).execute(
      `consignment:create:${input.operation_key}`,
      async () => {
        const service = container.resolve<ConsignmentService>("consignment");
        await actor(container, input.actor_id);
        const store = await readStore(container, input.stock_location_id);
        const fingerprint = createHash("sha256")
          .update(
            JSON.stringify({
              store: store.id,
              company: store.company.id,
              actor: input.actor_id,
              lines: input.lines
                .slice()
                .sort((a, b) => a.variant_id.localeCompare(b.variant_id)),
            }),
          )
          .digest("hex");
        const existing = await service.listConsignmentRequests({
          operation_key: input.operation_key,
        });
        if (existing.length) {
          if (
            existing[0].fingerprint !== fingerprint ||
            existing[0].company_id !== store.company.id
          )
            throw invalid("This request key has different content");
          return readRequest(container, existing[0].id);
        }
        await validateLines(container, input.lines);
        let created;
        try {
          created = await service.createRequestWithLines({
            operation_key: input.operation_key,
            fingerprint,
            company_id: store.company.id,
            stock_location_id: store.id,
            creator_id: input.actor_id,
            lines: input.lines.map((line, position) => ({ ...line, position })),
          });
        } catch (error) {
          const [winner] = await service.listConsignmentRequests({
            operation_key: input.operation_key,
          });
          if (!winner) throw error;
          if (winner.fingerprint !== fingerprint)
            throw invalid("This request key has different content");
          created = winner;
        }
        return readRequest(container, created.id);
      },
      { timeout: 30 },
    );
    return new StepResponse(result);
  },
);
const consignmentCreateRequestWorkflow = createWorkflow(
  "consignment-create-request",
  function (input: CreateInput) {
    return new WorkflowResponse(consignmentCreateRequestStep(input));
  },
);
const consignmentRequestActionStep = createStep(
  "consignment-request-action",
  async (input: ActionInput, { container }) => {
    const result = await container.resolve(Modules.LOCKING).execute(
      `consignment:request:${input.id}`,
      async () => {
        const service = container.resolve<ConsignmentService>("consignment");
        const merchant = await actor(container, input.actor_id);
        const [row] = await queryRequests(container, { id: input.id });
        if (!row)
          throw new MedusaError(
            MedusaError.Types.NOT_FOUND,
            "Request not found",
          );
        const store = await readStore(container, row.stock_location_id);
        if (store.company.id !== row.company_id)
          throw invalid("Store company no longer matches this request");
        if (input.action === "reject" && !input.reason?.trim())
          throw invalid("A rejection reason is required");
        if (
          input.action === "cancel" &&
          ((await service.listLogisticsOperations({ request_id: row.id }))
            .length ||
            row.fulfillment)
        )
          throw invalid("Cancellation is forbidden after logistics has begun");
        const next = {
          submit: "submitted",
          approve: "approved",
          reject: "rejected",
          cancel: "cancelled",
        }[input.action];
        if (!next) throw invalid("Unknown action");
        if (row.status === next) {
          if (
            input.action === "reject" &&
            input.reason?.trim() !== row.rejection_reason
          )
            throw invalid("This request was rejected with a different reason");
          return readRequest(container, row.id);
        }
        const allowed =
          input.action === "submit"
            ? row.status === "draft"
            : input.action === "cancel"
              ? ["draft", "submitted", "approved"].includes(row.status)
              : row.status === "submitted";
        if (!allowed)
          throw invalid(
            "This action is unavailable for the current request state",
          );
        if (input.action === "submit" || input.action === "approve") {
          await validateLines(container, row.lines);
        }
        const now = new Date();
        const data: any = { status: next };
        if (input.action === "submit") data.submitted_at = now;
        if (input.action === "approve" || input.action === "reject") {
          data.decision_actor_id = merchant.id;
          data.decision_at = now;
        }
        if (input.action === "reject")
          data.rejection_reason = input.reason!.trim();
        if (input.action === "cancel") {
          data.cancelled_at = now;
          data.cancelled_by = merchant.id;
        }
        if (input.action === "approve") {
          if (
            row.lines.some((l: any) => !l.variant?.product) ||
            !row.company ||
            !row.stock_location
          )
            throw invalid("Request references are unavailable");
          data.approval_snapshot = {
            actor: merchant,
            date: now.toISOString(),
            company: row.company,
            store: row.stock_location,
            lines: row.lines
              .slice()
              .sort((a: any, b: any) => a.position - b.position)
              .map((l: any) => ({
                variant_id: l.variant_id,
                product: l.variant.product.title,
                variant: l.variant.title,
                quantity: l.quantity,
              })),
          };
        }
        // Conditional UPDATE is the database boundary if locks are supplied by different processes.
        const updated = await service.applyTransition({
          id: row.id,
          previous: row.status,
          data,
        });
        if (!updated.length)
          throw invalid(
            "Another action already changed this request; refresh and retry",
          );
        return readRequest(container, row.id);
      },
      { timeout: 30 },
    );
    return new StepResponse(result);
  },
);
const consignmentRequestActionWorkflow = createWorkflow(
  "consignment-request-action",
  function (input: ActionInput) {
    return new WorkflowResponse(consignmentRequestActionStep(input));
  },
);

export { consignmentCreateRequestWorkflow as createRequestWorkflow };

export { consignmentRequestActionWorkflow as requestActionWorkflow };

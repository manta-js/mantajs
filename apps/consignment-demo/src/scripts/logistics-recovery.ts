// Test-only reconstruction of owned persisted intermediate states. No HTTP flags.
import type { ExecArgs } from "@medusajs/framework/types";
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils";
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import assert from "node:assert/strict";
export default async function main({ container }: ExecArgs) {
  const episode = path.resolve(process.env.CONSIGNMENT_ARTIFACT_ROOT!);
  const input = JSON.parse(
    await readFile(
      path.join(episode, ".private/logistics-test-input.json"),
      "utf8",
    ),
  );
  const query = container.resolve(ContainerRegistrationKeys.QUERY),
    service: any = container.resolve("consignment");
  const {
    data: [r],
  } = await query.graph({
    entity: "consignment_request",
    fields: ["*", "stock_location.name", "fulfillment.*"],
    filters: { id: input.request_id },
  });
  assert.ok(r.stock_location?.name.startsWith("logistics-recovery-"));
  const key = `consignment:deposit:${r.id}`;
  let output: any = { mode: input.mode, request_id: r.id };
  if (input.mode === "unlink") {
    assert.ok(r.fulfillment?.id);
    await container
      .resolve(ContainerRegistrationKeys.LINK)
      .dismiss({
        consignment: { consignment_request_id: r.id },
        [Modules.FULFILLMENT]: { fulfillment_id: r.fulfillment.id },
      });
    output.fulfillment_id = r.fulfillment.id;
  } else if (input.mode === "partial-reservation") {
    const [template] = await service.listLogisticsOperations({
      request_id: input.template_id,
    });
    assert.ok(template);
    const plan = template.plan;
    assert.equal(plan.target.id, r.stock_location_id);
    assert.ok(plan.source.name.startsWith("logistics-recovery-"));
    assert.deepEqual(
      plan.lines.map((l: any) => ({
        variant_id: l.variant_id,
        quantity: l.quantity,
      })),
      (r.approval_snapshot as any).lines.map((l: any) => ({
        variant_id: l.variant_id,
        quantity: l.quantity,
      })),
    );
    const op = await service.createLogisticsOperations({
      operation_key: key,
      request_id: r.id,
      actor_id: r.decision_actor_id,
      plan,
    });
    const l = plan.lines[0];
    const res = await container
      .resolve(Modules.INVENTORY)
      .createReservationItems({
        inventory_item_id: l.inventory_item_id,
        location_id: plan.source.id,
        quantity: l.quantity,
        external_id: `${key}:reserve:${l.inventory_item_id}`,
        created_by: r.decision_actor_id,
        allow_backorder: false,
      });
    output = { ...output, operation_id: op.id, reservation_id: res.id };
  } else if (input.mode === "native-date") {
    assert.ok(r.fulfillment?.id);
    await container
      .resolve(Modules.FULFILLMENT)
      .updateFulfillment(r.fulfillment.id, { shipped_at: new Date() });
  } else throw new Error("Unknown reconstruction");
  await writeFile(
    path.join(episode, ".private/logistics-test-output.json"),
    JSON.stringify(output, null, 2),
    { mode: 0o600 },
  );
  console.log("PASS owned test reconstruction:", input.mode);
}

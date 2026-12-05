import assert from "node:assert/strict";
import type { ExecArgs } from "@medusajs/framework/types";
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils";
import { validateSalesReportWorkflow } from "@b2b/consignment/workflows";
import { guard } from "./seed";

export default async function verify({ container }: ExecArgs) {
  guard();
  const id = process.env.CONSIGNMENT_DELIVERY_REPORT;
  const kind = process.env.CONSIGNMENT_DELIVERY_FAULT;
  assert.ok(id?.startsWith("csale_"));
  const methods = {
    create: [Modules.FULFILLMENT, "createFulfillment"],
    legacy: [Modules.FULFILLMENT, "createFulfillment"],
    link: [ContainerRegistrationKeys.LINK, "create"],
    fulfillment: [Modules.ORDER, "registerFulfillment"],
    shipment: [Modules.ORDER, "registerShipment"],
    delivery: [Modules.ORDER, "registerDelivery"],
  };
  assert.ok(kind && Object.hasOwn(methods, kind));
  const query = container.resolve(ContainerRegistrationKeys.QUERY);
  const { data: reports } = await query.graph({
    entity: "consignment_sales_report",
    fields: ["id", "snapshot", "declarant_id"],
    filters: { id },
  });
  const report: any = reports[0];
  assert.ok(report?.snapshot?.store?.name?.startsWith("sales-"));
  const [module, method] = methods[kind as keyof typeof methods];
  const service: any = container.resolve(module);
  const original = service[method];
  let injected = false;
  service[method] = async function (...args: any[]) {
    const input = args[0];
    const owns =
      kind === "link"
        ? !!input[Modules.ORDER]?.order_id &&
          !!input[Modules.FULFILLMENT]?.fulfillment_id
        : input.metadata?.consignment_sales_report_id === id;
    if (owns && kind === "legacy") {
      injected = true;
      throw new Error(
        "Reconstructed legacy sale before native delivery recording",
      );
    }
    const result = await original.apply(this, args);
    if (owns && !injected) {
      injected = true;
      throw new Error(`Lost response after committed native sales ${kind}`);
    }
    return result;
  };
  try {
    await assert.rejects(
      validateSalesReportWorkflow(container).run({
        input: { id: id!, actor_id: report.declarant_id },
      }),
    );
    assert.ok(injected, "The scoped post-commit fault must have executed");
    console.log(
      kind === "legacy"
        ? "PASS reconstructed already-debited sales Order without Fulfillment"
        : `PASS actual native ${kind} commit before injected lost response; report ready for HTTP retry`,
    );
  } finally {
    service[method] = original;
  }
}

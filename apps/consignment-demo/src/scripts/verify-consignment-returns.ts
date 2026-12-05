import type { ExecArgs } from "@medusajs/framework/types";
import assert from "node:assert/strict";
import { ContainerRegistrationKeys } from "@medusajs/framework/utils";
import { guard } from "./seed";
export default async function verify({ container }: ExecArgs) {
  guard();
  const { data } = await container
    .resolve(ContainerRegistrationKeys.QUERY)
    .graph({
      entity: "consignment_return",
      fields: [
        "id",
        "company.id",
        "company.name",
        "stock_location.id",
        "stock_location.name",
        "creator.id",
        "lines.quantity",
        "lines.variant.id",
        "lines.variant.product.title",
        "fulfillment.id",
        "fulfillment.delivered_at",
        "fulfillment.items.quantity",
      ],
      filters: { id: process.env.CONSIGNMENT_VERIFY_RETURN },
    });
  assert.equal(data.length, 1);
  const row: any = data[0];
  assert.ok(
    row.company?.id &&
      row.stock_location?.id &&
      row.creator?.id &&
      row.fulfillment?.delivered_at,
  );
  assert.ok(
    row.lines.length &&
      row.lines.every((l: any) => l.variant?.id && l.variant.product?.title),
  );
  console.log(
    "PASS installed Consignment return native Query, Company/actor/variant read-only links and real delivered Fulfillment",
  );
}

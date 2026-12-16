import { once } from "node:events";
import { finished } from "node:stream/promises";
import {
  StepResponse,
  type StepExecutionContext,
} from "@medusajs/framework/workflows-sdk";
import { Modules, deduplicate, MedusaError } from "@medusajs/framework/utils";
import { getOrdersListWorkflow } from "@medusajs/medusa/core-flows";
import { json2csv } from "json-2-csv";
import {
  orderAttributionFilter,
  scopedOrderFilters,
  type OrderAttribution,
} from "./order-segmentation";

export type ScopedOrderExportInput = {
  select: string[];
  filter?: Record<string, unknown>;
  attribution: OrderAttribution;
  batch_size?: number;
};

function orderExportFields(order: Record<string, any>) {
  const customer = order.customer || {};
  const address = order.shipping_address || {};
  return {
    Order_ID: order.id,
    Display_ID: order.display_id,
    "Order status": order.status,
    Date: order.created_at,
    "Customer First name": customer.first_name || "",
    "Customer Last name": customer.last_name || "",
    "Customer Email": customer.email || "",
    "Customer ID": customer.id || "",
    "Shipping Address 1": address.address_1 || "",
    "Shipping Address 2": address.address_2 || "",
    "Shipping Country Code": address.country_code || "",
    "Shipping City": address.city || "",
    "Shipping Postal Code": address.postal_code || "",
    "Shipping Region ID": order.region_id,
    "Fulfillment Status": order.fulfillment_status,
    "Payment Status": order.payment_status,
    Subtotal: order.subtotal,
    "Shipping Total": order.shipping_total,
    "Discount Total": order.discount_total,
    "Gift Card Total": order.gift_card_total,
    "Refunded Total": order.refunded_total,
    "Tax Total": order.tax_total,
    Total: order.total,
    "Currency Code": order.currency_code,
  };
}

// Read the field names before JSON serialization drops undefined values.
const orderCsvColumns = Object.keys(orderExportFields({}));
export const emptyOrderCsv = orderCsvColumns.join(",") + "\n";

export function normalizeOrderForExport(order: Record<string, any>) {
  return JSON.parse(JSON.stringify(orderExportFields(order)));
}

export function orderCsvPage(orders: Record<string, any>[], first: boolean) {
  return json2csv(orders.map(normalizeOrderForExport), {
    keys: orderCsvColumns,
    prependHeader: first,
    preventCsvInjection: true,
    emptyFieldValue: "",
  });
}

export async function writeScopedOrderExport(
  input: ScopedOrderExportInput,
  { container }: Pick<StepExecutionContext, "container">,
) {
  const pageSize = input.batch_size ?? 50;
  if (!Number.isInteger(pageSize) || pageSize < 1 || pageSize > 100)
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      "Order export batch size must be between 1 and 100",
    );
  const fileModule = container.resolve(Modules.FILE);
  const filename = `${Date.now()}-order-exports.csv`;
  const { writeStream, promise, fileKey } = await fileModule.getUploadStream({
    filename,
    mimeType: "text/csv",
  });
  const cancellation = new AbortController();
  let uploadError: Error | undefined;
  const recordFailure = (reason: unknown) => {
    if (uploadError) return;
    uploadError =
      reason instanceof Error
        ? reason
        : new MedusaError(MedusaError.Types.UNEXPECTED_STATE, String(reason));
    cancellation.abort(uploadError);
  };
  const streamFinished = finished(writeStream, {
    readable: false,
    cleanup: true,
  });
  // Providers expose two independent failure channels. Observe both even while
  // querying the next page; a successful upload does not release backpressure.
  void streamFinished.catch(recordFailure);
  void promise.catch(recordFailure);
  const fields = deduplicate([
    ...input.select,
    "id",
    "status",
    "items.*",
    "customer.*",
    "shipping_address.*",
  ]);
  let hasHeader = false;
  try {
    let cursor: string | undefined;
    for (;;) {
      // Raw fragments are single-use ORM handles. Rebuild here after any
      // durable-workflow resume and for every page, never in persisted input.
      const { result } = await getOrdersListWorkflow(container).run({
        input: {
          fields,
          variables: {
            filters: scopedOrderFilters(
              input.filter ?? {},
              orderAttributionFilter(input.attribution),
              { is_draft_order: false },
              ...(cursor ? [{ id: { $gt: cursor } }] : []),
            ),
            skip: 0,
            take: pageSize,
            order: { id: "ASC" },
          },
        },
      });
      // A provider may fail while the next database page is in flight.
      // Do not wait for a drain event that an already failed stream cannot emit.
      if (uploadError) throw uploadError;
      const orders = Array.isArray(result) ? result : result.rows;
      if (!orders.length) break;
      const csv = orderCsvPage(orders, !hasHeader);
      if (!writeStream.write((hasHeader ? "\n" : "") + csv)) {
        try {
          await once(writeStream, "drain", { signal: cancellation.signal });
        } catch (error) {
          throw uploadError ?? error;
        }
      }
      hasHeader = true;
      if (orders.length < pageSize) break;
      cursor = orders[orders.length - 1].id;
    }
    if (!hasHeader) writeStream.write(emptyOrderCsv);
    writeStream.end();
    await Promise.all([streamFinished, promise]);
  } catch (error) {
    // Closing the local stream must not depend on a provider promise that may
    // never settle after a premature close. Its rejection is already observed.
    writeStream.destroy();
    await fileModule.deleteFiles(fileKey);
    throw error;
  }
  return new StepResponse({ id: fileKey, filename }, fileKey);
}

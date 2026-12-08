import {
  StepResponse,
  type StepExecutionContext,
} from "@medusajs/framework/workflows-sdk";
import {
  ContainerRegistrationKeys,
  MedusaError,
  deduplicate,
} from "@medusajs/framework/utils";
import { json2csv } from "json-2-csv";
import { streamExportFile } from "./export-stream";
import {
  b2cCustomerIds,
  customerRelationFields,
  withScopedCustomerRelations,
} from "./native-segmentation";

/**
 * B2C customer export with native input, JSON records, hook and notifications.
 * CSV intentionally uses fixed columns and JSON cells instead of native flattened
 * columns; see operations.md and the CUSTOMER-CSV-STABLE-SCHEMA deviation.
 * Customers are B2C customers; their `orders` are personal orders only.
 */
export type ScopedCustomerExportInput = {
  select?: string[];
  filter?: Record<string, any>;
  format?: "csv" | "json";
  batch_size?: number | string;
  to?: string;
};

export type ScopedCustomerFileInput = {
  select?: string[];
  format?: "csv" | "json";
  batch_size?: number | string;
  customer_ids: string[];
  additional_data?: Record<string, Record<string, unknown>>;
};

/** Native export-customers default fields. */
export const customerExportFields = [
  "id",
  "email",
  "first_name",
  "last_name",
  "company_name",
  "phone",
  "has_account",
  "created_by",
  "created_at",
  "updated_at",
  "metadata",
  "addresses.*",
  "groups.id",
  "groups.name",
  "orders.id",
  "orders.display_id",
  "orders.status",
  "orders.email",
  "orders.currency_code",
  "orders.total",
  "orders.created_at",
];

// A fixed schema avoids discovering incompatible columns on successive pages.
// Variable keys and relation lengths stay inside JSON cells.
const customerCsvColumns = deduplicate(
  customerExportFields.map((field) => field.split(".")[0]),
);

/** Native parsing, bounded to 100 records per page, with positive sizes only. */
export function exportBatchSize(value: unknown, fallback: number) {
  const size = parseInt(value as string, 10);
  if (isNaN(size)) return Math.min(fallback, 100);
  if (size < 1)
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      "Customer export batch size must be positive",
    );
  return Math.min(size, 100);
}

/** Native record: the customer merged with the hook's PII slices. */
export function normalizeCustomerForExport(
  customer: Record<string, unknown>,
  additionalData?: Record<string, unknown>,
) {
  const record = { ...customer };
  if (additionalData && typeof additionalData === "object")
    for (const [key, value] of Object.entries(additionalData)) record[key] = value;
  return JSON.parse(JSON.stringify(record));
}

/** Runs in the background step; the raw B2C predicate is rebuilt per page. */
export async function collectB2CCustomerIds(
  input: Pick<ScopedCustomerExportInput, "filter" | "batch_size">,
  { container }: Pick<StepExecutionContext, "container">,
) {
  return new StepResponse(
    await b2cCustomerIds(container, input.filter, exportBatchSize(input.batch_size, 200)),
  );
}

export async function writeScopedCustomerExport(
  input: ScopedCustomerFileInput,
  { container }: Pick<StepExecutionContext, "container">,
) {
  const format = input.format === "csv" ? "csv" : "json";
  const filename = `${Date.now()}-customer-exports.${format}`;
  const pageSize = exportBatchSize(input.batch_size, 50);
  const split = customerRelationFields(
    deduplicate([...customerExportFields, ...(input.select ?? [])]),
  );
  const query = container.resolve(ContainerRegistrationKeys.QUERY);
  const ids = input.customer_ids ?? [];
  const fileKey = await streamExportFile(
    container,
    { filename, mimeType: format === "csv" ? "text/csv" : "application/json" },
    async (write, checkpoint) => {
      let hasHeader = false;
      let hasRecord = false;
      if (format === "json") await write("[");
      for (let i = 0; i < ids.length; i += pageSize) {
        const { data } = await query.graph({
          entity: "customer",
          fields: split.customer,
          filters: { id: ids.slice(i, i + pageSize) },
        });
        // Personal orders only, read with a fresh single-use predicate.
        const customers = await withScopedCustomerRelations(container, data, split, {
          type: "personal",
        });
        checkpoint();
        if (!customers.length) continue;
        const records = customers.map((customer: any) =>
          normalizeCustomerForExport(customer, input.additional_data?.[customer.id]),
        );
        if (format === "json") {
          await write(
            (hasRecord ? "," : "") + records.map((r) => JSON.stringify(r)).join(","),
          );
          hasRecord = true;
        } else {
          const csvRecords = records.map((record: Record<string, unknown>) => ({
            ...record,
            additional_fields: Object.fromEntries(
              Object.entries(record).filter(([key]) => !customerCsvColumns.includes(key)),
            ),
          }));
          const csv = json2csv(csvRecords, {
            keys: [...customerCsvColumns, "additional_fields"],
            prependHeader: !hasHeader,
            expandNestedObjects: false,
            expandArrayObjects: false,
            unwindArrays: false,
            preventCsvInjection: true,
            emptyFieldValue: "",
          });
          await write((hasHeader ? "\n" : "") + csv);
          hasHeader = true;
        }
      }
      if (format === "json") await write("]");
    },
  );
  return new StepResponse({ id: fileKey, filename }, fileKey);
}

import {
  WorkflowResponse,
  createHook,
  createStep,
  createWorkflow,
  transform,
} from "@medusajs/framework/workflows-sdk";
import { Modules } from "@medusajs/framework/utils";
import {
  notifyOnFailureStep,
  sendNotificationsStep,
  useQueryGraphStep,
} from "@medusajs/medusa/core-flows";
import {
  collectB2CCustomerIds,
  writeScopedCustomerExport,
  type ScopedCustomerExportInput,
} from "../lib/customer-export";

const b2bCollectB2cCustomerIdsToExportStep = createStep(
  "b2b-collect-b2c-customer-ids-to-export",
  collectB2CCustomerIds,
);

const b2bExportScopedCustomersFileStep = createStep(
  "b2b-export-scoped-customers-file",
  writeScopedCustomerExport,
  async (fileId, { container }) => {
    if (fileId) await container.resolve(Modules.FILE).deleteFiles(fileId);
  },
);

/**
 * Native Customer export for B2C customers with personal orders only. Modules
 * that contribute PII to Medusa's export-customers `customerDataExport` hook
 * register the same handler on this workflow's hook.
 */
export const exportScopedCustomersWorkflow = createWorkflow(
  { name: "b2b-export-scoped-customers", store: true },
  (input: ScopedCustomerExportInput) => {
    const failure = transform({ input }, ({ input }) => [
      {
        to: input.to ?? "",
        channel: "feed",
        template: "admin-ui",
        data: {
          title: "Customer export",
          description: "Failed to export customers, please try again later.",
        },
      },
    ]);
    notifyOnFailureStep(failure);
    const customerIds = b2bCollectB2cCustomerIdsToExportStep({
      filter: input.filter,
      batch_size: input.batch_size,
    }).config({ async: true, backgroundExecution: true });
    const customerDataExport = createHook("customerDataExport", {
      customer_ids: customerIds,
      filter: input.filter,
    });
    const additionalData = customerDataExport.getResult();
    const fileInput = transform(
      { input, customerIds, additionalData },
      ({ input, customerIds, additionalData }) => ({
        select: input.select ?? [],
        format: input.format,
        batch_size: input.batch_size,
        customer_ids: customerIds,
        additional_data: (additionalData ?? {}) as Record<
          string,
          Record<string, unknown>
        >,
      }),
    );
    const file = b2bExportScopedCustomersFileStep(fileInput);
    const { data: details } = useQueryGraphStep({
      entity: "file",
      fields: ["id", "url"],
      filters: { id: file.id },
      options: { isList: false },
    });
    const notifications = transform(
      { file, details, input },
      ({ file, details, input }) => [
        {
          to: input.to ?? "",
          channel: "feed",
          template: "admin-ui",
          data: {
            title: "Customer export",
            description: "Customer export completed successfully!",
            file: {
              filename: file.filename,
              url: (details as any).url,
              mimeType: input.format === "csv" ? "text/csv" : "application/json",
            },
          },
        },
      ],
    );
    sendNotificationsStep(notifications);
    return new WorkflowResponse(file, { hooks: [customerDataExport] });
  },
);

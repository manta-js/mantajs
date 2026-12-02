import {
  createStep,
  createWorkflow,
  transform,
} from "@medusajs/framework/workflows-sdk";
import { Modules } from "@medusajs/framework/utils";
import {
  notifyOnFailureStep,
  sendNotificationsStep,
  useRemoteQueryStep,
} from "@medusajs/medusa/core-flows";
import {
  writeScopedOrderExport,
  type ScopedOrderExportInput,
} from "../lib/order-export";

const b2bExportScopedOrdersFileStep = createStep(
  "b2b-export-scoped-orders-file",
  writeScopedOrderExport,
  async (fileId, { container }) => {
    if (fileId) await container.resolve(Modules.FILE).deleteFiles(fileId);
  },
);

export const exportScopedOrdersWorkflow = createWorkflow(
  { name: "b2b-export-scoped-orders", store: true },
  (input: ScopedOrderExportInput) => {
    const file = b2bExportScopedOrdersFileStep(input).config({
      async: true,
      backgroundExecution: true,
    });
    notifyOnFailureStep([
      {
        to: "",
        channel: "feed",
        template: "admin-ui",
        data: {
          title: "Order export",
          description: "Failed to export orders, please try again later.",
        },
      },
    ]);
    const details = useRemoteQueryStep({
      fields: ["id", "url"],
      entry_point: "file",
      variables: { id: file.id },
      list: false,
    });
    const notifications = transform({ file, details }, ({ file, details }) => [
      {
        to: "",
        channel: "feed",
        template: "admin-ui",
        data: {
          title: "Order export",
          description: "Order export completed successfully!",
          file: {
            filename: file.filename,
            url: details.url,
            mimeType: "text/csv",
          },
        },
      },
    ]);
    sendNotificationsStep(notifications);
  },
);

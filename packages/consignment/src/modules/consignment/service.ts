import ConsignmentStockCount from "./models/stock-count";
import ConsignmentStockCountLine from "./models/stock-count-line";
import ConsignmentReturn from "./models/consignment-return";
import ConsignmentReturnLine from "./models/consignment-return-line";
import {
  MedusaService,
  defineJoinerConfig,
  InjectTransactionManager,
  InjectManager,
  MedusaContext,
} from "@medusajs/framework/utils";
import type { Context } from "@medusajs/framework/types";
import ConsignmentRequest from "./models/consignment-request";
import ConsignmentRequestLine from "./models/consignment-request-line";
import LogisticsOperation from "./models/logistics-operation";
import StockEffect from "./models/stock-effect";
import ConsignmentSalesReport from "./models/sales-report";
import ConsignmentSalesReportLine from "./models/sales-report-line";
export default class ConsignmentService extends MedusaService({
  ConsignmentStockCount,
  ConsignmentStockCountLine,
  ConsignmentRequest,
  ConsignmentRequestLine,
  LogisticsOperation,
  StockEffect,
  ConsignmentSalesReport,
  ConsignmentSalesReportLine,
  ConsignmentReturn,
  ConsignmentReturnLine,
}) {
  // eslint-disable-next-line @medusajs/service-methods-must-be-async -- Native IModuleService requires a synchronous ModuleJoinerConfig.
  __joinerConfig() {
    return defineJoinerConfig("consignment", {
      models: [
        ConsignmentRequest,
        ConsignmentRequestLine,
        LogisticsOperation,
        StockEffect,
        ConsignmentSalesReport,
        ConsignmentSalesReportLine,
        ConsignmentReturn,
        ConsignmentReturnLine,
        ConsignmentStockCount,
        ConsignmentStockCountLine,
      ],
      alias: [
        {
          name: ["consignment_stock_effect", "consignment_stock_effects"],
          entity: "ConsignmentStockEffect",
          args: { methodSuffix: "StockEffects" },
        },
        {
          name: [
            "consignment_logistics_operation",
            "consignment_logistics_operations",
          ],
          entity: "ConsignmentLogisticsOperation",
          args: { methodSuffix: "LogisticsOperations" },
        },
      ],
    });
  }
  @InjectManager()
  @InjectTransactionManager()
  async createCountWithLines(
    data: any,
    @MedusaContext() context: Context = {},
  ) {
    const { lines, ...record } = data;
    const created = await this.createConsignmentStockCounts(record, context);
    await this.createConsignmentStockCountLines(
      lines.map((l: any) => ({ ...l, count_id: created.id })),
      context,
    );
    return created;
  }
  @InjectManager()
  @InjectTransactionManager()
  async createReturnWithLines(
    data: any,
    @MedusaContext() context: Context = {},
  ) {
    const { lines, ...record } = data;
    const created = await this.createConsignmentReturns(record, context);
    await this.createConsignmentReturnLines(
      lines.map((l: any) => ({ ...l, return_id: created.id })),
      context,
    );
    return created;
  }
  @InjectManager()
  @InjectTransactionManager()
  async createSalesReportWithLines(
    data: any,
    @MedusaContext() context: Context = {},
  ) {
    const { lines, ...report } = data;
    const created = await this.createConsignmentSalesReports(report, context);
    await this.createConsignmentSalesReportLines(
      lines.map((l: any) => ({ ...l, report_id: created.id })),
      context,
    );
    return created;
  }
  @InjectManager()
  @InjectTransactionManager()
  async createRequestWithLines(
    data: any,
    @MedusaContext() context: Context = {},
  ) {
    const { lines, ...request } = data;
    const created = await this.createConsignmentRequests(request, context);
    await this.createConsignmentRequestLines(
      lines.map((l: any) => ({ ...l, request_id: created.id })),
      context,
    );
    return created;
  }
  @InjectManager()
  @InjectTransactionManager()
  async applyTransition(
    input: { id: string; previous: string; data: Record<string, unknown> },
    @MedusaContext() context: Context = {},
  ) {
    // A single SQL compare-and-set, rather than a read followed by an ORM update.
    // All identifiers come from the internal allowlist, never HTTP input.
    const columns = [
      "status",
      "submitted_at",
      "decision_actor_id",
      "decision_at",
      "rejection_reason",
      "approval_snapshot",
      "cancelled_at",
      "cancelled_by",
    ];
    const entries = Object.entries(input.data).filter(([key]) =>
      columns.includes(key),
    );
    const values = entries.map(([key, value]) =>
      key === "approval_snapshot" ? JSON.stringify(value) : value,
    );
    const manager: any = context.transactionManager;
    return manager
      .getConnection()
      .execute(
        `UPDATE consignment_request SET ${entries.map(([key]) => `"${key}" = ?`).join(", ")}, updated_at = now() WHERE id = ? AND status = ? AND deleted_at IS NULL RETURNING id`,
        [...values, input.id, input.previous],
        "all",
        manager.getTransactionContext(),
      );
  }
}

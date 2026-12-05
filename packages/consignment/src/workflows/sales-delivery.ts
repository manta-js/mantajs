import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils";
import type {
  IFulfillmentModuleService,
  IOrderModuleService,
  MedusaContainer,
} from "@medusajs/framework/types";
import ConsignmentService from "../modules/consignment/service";
import {
  correlatedFulfillment,
  graph,
  invalidLogistics as invalid,
} from "../lib/logistics";

// An accepted sell-out is historical delivery evidence. Consignment has already
// debited Inventory; createOrderFulfillmentWorkflow would debit it a second time.
export async function recordSalesDelivery(
  container: MedusaContainer,
  report: any,
  orderId: string,
  actorId: string,
) {
  return container.resolve(Modules.LOCKING).execute(
    orderId,
    async () => {
      const service = container.resolve<ConsignmentService>("consignment");
      const orders = container.resolve<IOrderModuleService>(Modules.ORDER);
      const fulfillments = container.resolve<IFulfillmentModuleService>(
        Modules.FULFILLMENT,
      );
      const readOrder = async () =>
        (
          await graph(
            container,
            "order",
            [
              "id",
              "status",
              "is_draft_order",
              "metadata",
              "items.id",
              "items.variant_id",
              "items.quantity",
              "items.detail.fulfilled_quantity",
              "items.detail.shipped_quantity",
              "items.detail.delivered_quantity",
              "fulfillments.id",
            ],
            { id: orderId },
          )
        )[0];
      const order = await readOrder();
      if (
        !order ||
        order.is_draft_order ||
        order.status === "canceled" ||
        order.metadata?.consignment_sales_operation !==
          `consignment:sales:${report.operation_key}`
      )
        throw invalid(
          "The consignment sales Order requires reconciliation before delivery",
        );
      const plan = report.plan;
      if (
        !plan?.lines?.length ||
        order.items.length !== plan.lines.length ||
        plan.lines.some(
          (line: any) =>
            !order.items.some(
              (item: any) =>
                item.variant_id === line.variant_id &&
                Number(item.quantity) === line.quantity,
            ),
        )
      )
        throw invalid("The sales Order no longer matches the frozen report");
      const key = `consignment:sales-delivery:${report.id}`;
      let delivery = await correlatedFulfillment(
        container,
        report.stock_location_id,
        key,
      );
      if (order.fulfillments.some((f: any) => f.id !== delivery?.id))
        throw invalid(
          "An unrelated fulfillment already exists for the sales Order",
        );
      if (!plan.delivery) {
        const [location] = await graph(
          container,
          "stock_location",
          ["id", "address.*"],
          { id: report.stock_location_id },
        );
        if (!location?.address?.country_code || !location.address.address_1)
          throw invalid(
            "Configure a native store address before recording the sales delivery",
          );
        const {
          id: _id,
          created_at: _created,
          updated_at: _updated,
          deleted_at: _deleted,
          ...address
        } = location.address;
        plan.delivery = {
          actor_id: actorId,
          recorded_at: new Date().toISOString(),
          address,
        };
        await service.updateConsignmentSalesReports({ id: report.id, plan });
      }
      const frozen = plan.delivery;
      const items = plan.lines.map((line: any) => ({
        title: line.title,
        sku: line.sku,
        barcode: line.barcode,
        quantity: line.quantity,
        inventory_item_id: line.inventory_item_id,
        line_item_id: order.items.find(
          (item: any) => item.variant_id === line.variant_id,
        ).id,
      }));
      if (!delivery) {
        const [provider] = await graph(
          container,
          "fulfillment_provider",
          ["id", "is_enabled"],
          { id: "manual_manual" },
        );
        if (!provider?.is_enabled)
          throw invalid(
            "Enable native manual fulfillment for consignment sales delivery records",
          );
        delivery = await fulfillments.createFulfillment({
          location_id: report.stock_location_id,
          provider_id: "manual_manual",
          requires_shipping: false,
          packed_at: new Date(frozen.recorded_at),
          shipped_at: new Date(frozen.recorded_at),
          delivered_at: new Date(frozen.recorded_at),
          created_by: frozen.actor_id,
          delivery_address: frozen.address,
          items,
          metadata: {
            consignment_operation: key,
            consignment_sales_order_id: orderId,
            consignment_sales_report_id: report.id,
            evidence: "validated_sales_report",
            period_start: report.period_start,
            period_end: report.period_end,
          },
        });
      }
      const native = await fulfillments.retrieveFulfillment(delivery.id, {
        relations: ["items"],
      });
      const signature = (rows: any[]) =>
        rows
          .map((i) => [
            i.line_item_id,
            i.inventory_item_id,
            Number(i.quantity),
            i.title,
            i.sku,
            i.barcode,
          ])
          .sort((a, b) => String(a[0]).localeCompare(String(b[0])));
      if (
        native.canceled_at ||
        native.requires_shipping ||
        native.provider_id !== "manual_manual" ||
        native.location_id !== report.stock_location_id ||
        native.metadata?.consignment_operation !== key ||
        native.metadata?.consignment_sales_order_id !== orderId ||
        native.created_by !== frozen.actor_id ||
        [native.packed_at, native.shipped_at, native.delivered_at].some(
          (date) =>
            !date || new Date(date).toISOString() !== frozen.recorded_at,
        ) ||
        JSON.stringify(signature(native.items)) !==
          JSON.stringify(signature(items))
      )
        throw invalid(
          "The recorded sales delivery conflicts with the frozen report; reconciliation is required",
        );
      if (!order.fulfillments.length)
        await container.resolve(ContainerRegistrationKeys.LINK).create({
          [Modules.ORDER]: { order_id: orderId },
          [Modules.FULFILLMENT]: { fulfillment_id: native.id },
        });
      // Each native registration commits its entire item batch atomically. Read the
      // native quantities on retry, so a lost response cannot register a batch twice.
      for (const [field, register] of [
        ["fulfilled_quantity", orders.registerFulfillment.bind(orders)],
        ["shipped_quantity", orders.registerShipment.bind(orders)],
        ["delivered_quantity", orders.registerDelivery.bind(orders)],
      ] as const) {
        const current = await readOrder();
        if (
          current.items.every(
            (item: any) => Number(item.detail[field]) === Number(item.quantity),
          )
        )
          continue;
        if (
          !current.items.every((item: any) => Number(item.detail[field]) === 0)
        )
          throw invalid(
            "Unexpected partial sales delivery quantities require reconciliation",
          );
        await register({
          order_id: orderId,
          reference: Modules.FULFILLMENT,
          reference_id: native.id,
          created_by: frozen.actor_id,
          metadata: { consignment_sales_report_id: report.id },
          items: items.map((i) => ({
            id: i.line_item_id,
            quantity: i.quantity,
          })),
        });
      }
      return native.id;
    },
    { timeout: 30 },
  );
}

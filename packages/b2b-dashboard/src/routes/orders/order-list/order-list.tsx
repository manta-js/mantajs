import { CORE_LAYOUT_IDS } from "@medusajs/admin-shared"

import { OrderListTable } from "./components/order-list-table"

import { LayoutComposer } from "../../../components/layout-composer"
import { useCommerceSpace } from "../../../providers/commerce-space-provider"
import { useFeatureFlag } from "../../../providers/feature-flag-provider"
import { ConfigurableOrderListTable } from "./components/order-list-table/configurable-order-list-table"

export const OrderList = () => {
  const viewConfigurations = useFeatureFlag("view_configurations")
  const { space } = useCommerceSpace()
  // The configurable table reads its columns from the native view
  // configurations, which do not know the Company of the orders.
  const isViewConfigEnabled = viewConfigurations && space !== "b2b"

  return (
    <LayoutComposer
      widgetsZonePrefix="order.list"
      preferredLayoutId={CORE_LAYOUT_IDS.SINGLE_COLUMN}
      hasOutlet={false}
      sections={{
        main: (
          <LayoutComposer.Entry id="OrderListTable">
            {isViewConfigEnabled ? (
              <ConfigurableOrderListTable />
            ) : (
              <OrderListTable />
            )}
          </LayoutComposer.Entry>
        ),
      }}
    />
  )
}

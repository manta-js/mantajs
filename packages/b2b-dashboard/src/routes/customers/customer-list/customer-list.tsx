import { CORE_LAYOUT_IDS } from "@medusajs/admin-shared"

import { LayoutComposer } from "../../../components/layout-composer"
import { useCommerceSpace } from "../../../providers/commerce-space-provider"
import { useFeatureFlag } from "../../../providers/feature-flag-provider"
import { CustomerListTable } from "./components/customer-list-table"
import { ConfigurableCustomerListTable } from "./components/customer-list-table/configurable-customer-list-table"

export const CustomersList = () => {
  const viewConfigurations = useFeatureFlag("view_configurations")
  const { space } = useCommerceSpace()
  // The configurable table reads its columns from the native view
  // configurations, which do not know the Companies of the buyers.
  const isViewConfigEnabled = viewConfigurations && space !== "b2b"

  return (
    <LayoutComposer
      widgetsZonePrefix="customer.list"
      preferredLayoutId={CORE_LAYOUT_IDS.SINGLE_COLUMN}
      sections={{
        main: (
          <LayoutComposer.Entry id="CustomerListTable">
            {isViewConfigEnabled ? (
              <ConfigurableCustomerListTable />
            ) : (
              <CustomerListTable />
            )}
          </LayoutComposer.Entry>
        ),
      }}
    />
  )
}

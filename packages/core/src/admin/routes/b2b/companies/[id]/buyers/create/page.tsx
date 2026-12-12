import { coreLabel } from "../../../../../../i18n/core-labels";
import { PermissionGuard } from "@medusajs/dashboard/hooks";
import { commerceScreen } from "../../../../../../commerce/screen";
const view = commerceScreen("companyBuyerCreate");
const Page = () => <PermissionGuard permissions={["b2b_company:read", "b2b_company:update", "customer:read", "customer:create"]} requireAll><view.Page /></PermissionGuard>;
export default Page;
export const handle = { ...view.handle, permissions: ["b2b_company:read", "b2b_company:update", "customer:read", "customer:create"], requireAll: true, breadcrumb: () => coreLabel("Create buyer") };

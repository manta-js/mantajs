import { PermissionGuard } from "@medusajs/dashboard/hooks";
import { commerceScreen } from "../../../../../../commerce/screen";
const view = commerceScreen("companyBuyerCreate");
const Page = () => <PermissionGuard permission="customer:create"><view.Page /></PermissionGuard>;
export default Page;
export const handle = { ...view.handle, permissions: ["customer:create"], breadcrumb: () => "Create buyer" };

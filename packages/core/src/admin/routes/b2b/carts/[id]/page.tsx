import { PermissionGuard } from "@medusajs/dashboard/hooks";
import { CartDetail } from "../../../../components/cart-detail";

const Page = () => <PermissionGuard permission="b2b_company:read"><CartDetail /></PermissionGuard>;
export default Page;

export const handle = { breadcrumb: () => "Cart" };

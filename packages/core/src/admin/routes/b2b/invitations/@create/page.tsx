import { PermissionGuard } from "@medusajs/dashboard/hooks";
import { coreLabel } from "../../../../i18n/core-labels";
import { InviteForm } from "../components/invite-form";

// Native Admin SDK parallel route: the parent Invitations Outlet owns the
// controller and transient private receipt for both create and detail drawers.
const Page = () => <PermissionGuard permissions={["b2b_company:read", "b2b_company:update"]} requireAll><InviteForm /></PermissionGuard>;
export default Page;
export const handle = { breadcrumb: () => coreLabel("Invite") };

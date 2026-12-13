import { useParams } from "react-router-dom";
import { PermissionGuard } from "@medusajs/dashboard/hooks";
import { ApprovalsPage } from "../page";
import { ApprovalDrawer } from "../../../../components/approval-drawer";
export default function ApprovalDetail() { const { id } = useParams(); return <PermissionGuard permission="b2b_company:read"><ApprovalsPage />{id && <ApprovalDrawer id={id} />}</PermissionGuard>; }

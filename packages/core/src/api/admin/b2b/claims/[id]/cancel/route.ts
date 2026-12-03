/** Native Company guards remain; cancellation shares its linked Return lock. */
import { POST as nativePOST } from "@medusajs/medusa/api/admin/claims/[id]/cancel/route";
import { withCompanyReturnParentLock } from "../../../../../../lib/company-return-lock";
export const POST = withCompanyReturnParentLock("claim", nativePOST);

/** Native guards/validation remain; Company Return writes share the confirmation lock. */
import { POST as nativePOST, DELETE as nativeDELETE } from "@medusajs/medusa/api/admin/returns/[id]/shipping-method/[action_id]/route";
import { withCompanyReturnLock } from "../../../../../../../lib/company-return-lock";
export const POST = withCompanyReturnLock(nativePOST);
export const DELETE = withCompanyReturnLock(nativeDELETE);

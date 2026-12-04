/** Native guards/validation remain; Company Return writes share the confirmation lock. */
import { POST as nativePOST } from "@medusajs/medusa/api/admin/returns/[id]/shipping-method/route";
import { withCompanyReturnLock } from "../../../../../../lib/company-return-lock";
export const POST = withCompanyReturnLock(nativePOST);

/** Native guards/validation remain; Company Return writes share the confirmation lock. */
import { POST as nativePOST } from "@medusajs/medusa/api/admin/returns/[id]/route";
import { withCompanyReturnLock } from "../../../../../lib/company-return-lock";
export { GET } from "@medusajs/medusa/api/admin/returns/[id]/route";
export const POST = withCompanyReturnLock(nativePOST);

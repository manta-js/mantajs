import * as native from "@medusajs/medusa/api/admin/draft-orders/[id]/edit/shipping-methods/method/[method_id]/route";
import { companyDraftOperation } from "../../../../../../../../../lib/drafts";
export const POST = companyDraftOperation(native.POST);
export const DELETE = companyDraftOperation(native.DELETE);

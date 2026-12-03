import * as native from "@medusajs/medusa/api/admin/draft-orders/[id]/edit/request/route";
import { companyDraftOperation } from "../../../../../../../lib/drafts";
export const POST = companyDraftOperation(native.POST);

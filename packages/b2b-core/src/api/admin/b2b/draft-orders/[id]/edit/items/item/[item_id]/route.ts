import * as native from "@medusajs/medusa/api/admin/draft-orders/[id]/edit/items/item/[item_id]/route";
import { companyDraftOperation } from "../../../../../../../../../lib/drafts";
export const POST = companyDraftOperation(native.POST);

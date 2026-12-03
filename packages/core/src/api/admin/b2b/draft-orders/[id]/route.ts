import * as native from "@medusajs/medusa/api/admin/draft-orders/[id]/route";
import {
  companyDraftOperation,
  updateCompanyDraft,
  getCompanyDraft,
} from "../../../../../lib/drafts";
export const GET = getCompanyDraft;
export const POST = companyDraftOperation(updateCompanyDraft);
export const DELETE = companyDraftOperation(native.DELETE);

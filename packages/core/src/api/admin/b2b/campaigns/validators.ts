import { z } from "@medusajs/framework/zod";
import { AdminGetCampaignsParamsFields } from "@medusajs/medusa/api/admin/campaigns/validators";
import { applyAndAndOrOperators } from "@medusajs/medusa/api/utils/common-validators/index";
import { createFindParams, createOperatorMap } from "@medusajs/medusa/api/utils/validators";

// Native combobox hydration uses id, while the table exposes date/order query
// state. Retain the native strict contract and its logical operators.
const fields = AdminGetCampaignsParamsFields.extend({
  id: z.union([z.string(), z.array(z.string())]).optional(),
  created_at: createOperatorMap().optional(),
  updated_at: createOperatorMap().optional(),
});
export const AdminGetB2BCampaignsParams = createFindParams({ offset: 0, limit: 50 })
  .merge(fields)
  .merge(applyAndAndOrOperators(fields).strict());

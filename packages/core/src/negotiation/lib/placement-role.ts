import { draftPlacementExtensions } from "./draft-placement";
import type { MedusaContainer } from "@medusajs/framework/types";
import { MedusaError } from "@medusajs/framework/utils";
import { requireCompany, core } from "../../lib/context";
import { companyRole } from "../../lib/company-roles";

/** Admission precondition only. An Employee additionally needs the typed policy
 * validation AND a durable returned reservation before any PSP or conversion. */
export async function assertNegotiationOrderPlacement(
  scope: MedusaContainer,
  companyId: string,
  customerId: string,
) {
  await requireCompany(scope, companyId, customerId);
  const [buyer] = await core(scope).listBuyers({
    company_id: companyId, customer_id: customerId, active: true,
  }, { take: 1 });
  if (!buyer || (companyRole(buyer.role) !== "admin" && !draftPlacementExtensions(scope).length))
    throw new MedusaError(
      MedusaError.Types.NOT_ALLOWED,
      "Employee Order placement from an offer requires a qualified approval flow",
      "employee_offer_placement_unavailable",
    );
}

import { MedusaService, MedusaError } from "@medusajs/framework/utils";
import {
  BankTransferSetting,
  CompanyPaymentPolicy,
  PaymentTermTemplate,
  CompanyPaymentAgreement,
  OrderPaymentSchedule,
  PaymentInstallment,
  PaymentRequest,
  PaymentAllocation,
  PaymentScheduleEvent,
  PaymentShopCatalog,
  PaymentPolicyOverride,
} from "./models";
import {
  assertCartSessionsAllowed,
  paymentMethodsSchema,
} from "../../lib/policy";
import {
  catalogMethodsSchema,
  paymentOverridesSchema,
  companyOverrideScope,
} from "../../lib/policy";
import { resolveEffectivePaymentOptions } from "../../lib/effective-policy";
import type { PolicyCart } from "../../lib/policy";
export default class CompanyPaymentOptionsService extends MedusaService({
  BankTransferSetting,
  CompanyPaymentPolicy,
  PaymentTermTemplate,
  CompanyPaymentAgreement,
  OrderPaymentSchedule,
  PaymentInstallment,
  PaymentRequest,
  PaymentAllocation,
  PaymentScheduleEvent,
  PaymentShopCatalog,
  PaymentPolicyOverride,
}) {
  async assertCartAllowed(cart: PolicyCart): Promise<void> {
    const companyId = cart.metadata?.b2b_context?.company_id;
    if (!companyId) return;
    const [[policy], [catalog], [override]] = await Promise.all([
      this.listCompanyPaymentPolicies({ company_id: companyId }),
      this.listPaymentShopCatalogs(
        { scope: "shop" },
        { order: { version: "DESC" }, take: 1 },
      ),
      this.listPaymentPolicyOverrides(
        { scope: companyOverrideScope(companyId) },
        { order: { version: "DESC" }, take: 1 },
      ),
    ]);
    const legacy = paymentMethodsSchema.parse(policy?.methods ?? []);
    const methods = catalogMethodsSchema.parse(catalog?.methods ?? []);
    const rules = paymentOverridesSchema.parse(override?.overrides ?? []);
    const providers = [...methods, ...legacy].flatMap((m) => [
      m.provider_id,
      ...(m.terms?.installments ?? [])
        .map((i) => i.provider_id)
        .filter((id): id is string => !!id),
    ]);
    assertCartSessionsAllowed(
      resolveEffectivePaymentOptions(methods, legacy, rules, [], providers)
        .options,
      cart,
    );
  }
}

import {
  AbstractFulfillmentProviderService,
  ModuleProvider,
  Modules,
} from "@medusajs/framework/utils";
import { appendFileSync } from "node:fs";
import path from "node:path";

/** Disposable native ModuleProvider. Copy into consumer src/providers, register
 * {resolve:'./src/providers/autonomous-provider',id:'autonomous'} under fulfillment
 * options.providers alongside {resolve:'@medusajs/medusa/fulfillment-manual',id:'manual'}.
 * The class identifier produces provider ID autonomous-proof_autonomous.
 */
class AutonomousProofFulfillment extends AbstractFulfillmentProviderService {
  static identifier = "autonomous-proof";
  async getFulfillmentOptions() {
    return [{ id: "autonomous-proof" }];
  }
  async canCalculate() {
    return true;
  }
  async validateOption() {
    return true;
  }
  async validateFulfillmentData(_optionData: any, data: any) {
    return data;
  }
  async calculatePrice(optionData: any, _data: any, context: any) {
    // Native availability lists may calculate every provider, including this
    // option during unrelated personal/CompanyB base checkout scenarios.
    // Personal pricing stays usable, while the targeted Company test expects37.
    if (context.commerce_type !== "b2b")
      return {
        calculated_amount: 97,
        is_calculated_price_tax_inclusive: false,
      };
    if (
      !context.company_id ||
      !Array.isArray(context.customer?.groups) ||
      context.customer.groups.length !== 0
    )
      throw new Error(
        "Autonomous calculated provider: Company context missing or personal Customer groups leaked",
      );
    if (
      !context.from_location?.id ||
      !Array.isArray(context.items) ||
      !context.items.length ||
      context.items.some(
        (item: any) =>
          item.variant?.product?.shipping_profile?.id !==
          optionData.expected_profile_id,
      )
    )
      throw new Error(
        "Autonomous calculated provider: stock location or item shipping profile missing",
      );
    appendFileSync(
      path.join(process.cwd(), ".autonomous-provider.jsonl"),
      JSON.stringify({
        company_id: context.company_id,
        expected_company_id: optionData.expected_company_id,
        commerce_type: context.commerce_type,
        customer_id: context.customer?.id,
        groups: context.customer.groups,
        amount: 37,
      }) + "\n",
      { mode: 0o600 },
    );
    return { calculated_amount: 37, is_calculated_price_tax_inclusive: false };
  }
  async createFulfillment() {
    return { data: {}, labels: [] };
  }
  async cancelFulfillment() {
    return {};
  }
  async createReturnFulfillment() {
    return { data: {}, labels: [] };
  }
}
export default ModuleProvider(Modules.FULFILLMENT, {
  services: [AutonomousProofFulfillment],
});

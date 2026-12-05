import { readFile } from "node:fs/promises";
import { demoTaxDecision } from "./policy";
export default class DemoTaxProvider {
  static identifier = "demo-tax";
  private options: any;
  constructor(_container: any, options: any) {
    this.options = options;
  }
  getIdentifier() {
    return "tp_demo-tax";
  }
  async getTaxLines(items: any[], shipping: any[], context: any) {
    const companyId = context.additional_context?.company_id;
    let profile = {};
    if (companyId) {
      const fixture = JSON.parse(
        await readFile(this.options.fixturePath, "utf8"),
      );
      profile = fixture.proposition_demo?.tax_profiles?.[companyId] || {};
    }
    const rule = demoTaxDecision(
      context.address.country_code,
      profile,
      !!companyId,
    );
    return [
      ...items.map((l) => ({
        line_item_id: l.line_item.id,
        ...rule,
        provider_id: this.getIdentifier(),
      })),
      ...shipping.map((l) => ({
        shipping_line_id: l.shipping_line.id,
        ...rule,
        provider_id: this.getIdentifier(),
      })),
    ];
  }
}

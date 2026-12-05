import { MedusaError } from "@medusajs/framework/utils";
import { AbstractFulfillmentProviderService } from "@medusajs/framework/utils";
import type { CalculateShippingOptionPriceContext } from "@medusajs/framework/types";
import { liveItems } from "../../lib/items";
import { totalWeight } from "../../lib/rules";
export default class WeightShippingProvider extends AbstractFulfillmentProviderService {
  static identifier = "weight-shipping";
  private query_: any;
  private rates_: any;
  constructor(container: any) {
    super();
    this.query_ = container.query;
    this.rates_ = container.weight_shipping;
  }
  async getFulfillmentOptions() {
    const options: { id: string; name: string; rate_card_id: string }[] = [];
    let skip = 0;
    let count: number;
    do {
      const [cards, total] = await this.rates_.listAndCountWeightRateCards(
        { archived: false },
        { skip, take: 100, order: { name: "ASC", id: "ASC" } },
      );
      count = total;
      for (const card of cards) {
        if (!card.active_version_id) continue;
        const version = await this.rates_.retrieveWeightRateVersion(
          card.active_version_id,
        );
        if (!version.published_at || version.rate_card_id !== card.id) continue;
        // Native Admin persists the selected fulfillment option as ShippingOption.data.
        options.push({ id: card.id, name: card.name, rate_card_id: card.id });
      }
      skip += cards.length;
      if (!cards.length) break;
    } while (skip < count);
    return options;
  }
  async canCalculate() {
    return true;
  }
  async validateOption(data: Record<string, unknown>) {
    return (
      typeof data.rate_card_id === "string" &&
      (!data.version_id || typeof data.version_id === "string")
    );
  }
  async validateFulfillmentData(
    _option: Record<string, unknown>,
    _data: Record<string, unknown>,
    _context: any,
  ) {
    return {};
  }
  async calculatePrice(
    option: Record<string, unknown>,
    _data: Record<string, unknown>,
    context: CalculateShippingOptionPriceContext,
  ) {
    if (!this.query_ || !this.rates_)
      throw new MedusaError(
        MedusaError.Types.UNEXPECTED_STATE,
        "Weight shipping requires Fulfillment dependencies query and weight_shipping",
      );
    if (!(await this.validateOption(option)))
      throw new MedusaError(
        MedusaError.Types.UNEXPECTED_STATE,
        "Shipping option requires a rate card",
      );
    const items = await liveItems(this.query_, context.items);
    const pin = (context as any).weight_shipping_pin;
    const pinned =
      pin?.rate_card_id === option.rate_card_id ? pin.version_id : undefined;
    let currency = context.currency_code;
    if (!currency && context.id) {
      const { data } = await this.query_.graph({
        entity: "order",
        fields: ["id", "currency_code"],
        filters: { id: context.id },
      });
      currency = data[0]?.currency_code;
    }
    const result = await this.rates_.calculate(
      option.rate_card_id,
      pinned ?? option.version_id,
      context.shipping_address?.country_code,
      currency,
      totalWeight(items),
    );
    return {
      calculated_amount: result.amount,
      is_calculated_price_tax_inclusive: result.is_tax_inclusive,
    };
  }
  async createFulfillment() {
    return { data: {}, labels: [] };
  }
  async cancelFulfillment() {
    return {};
  }
  async createReturnFulfillment(): Promise<never> {
    throw new MedusaError(
      MedusaError.Types.UNEXPECTED_STATE,
      "Configure a separate return shipping option",
    );
  }
}

import {
  AbstractFulfillmentProviderService,
  ModuleProvider,
  Modules,
} from "@medusajs/framework/utils";
class GuideFulfillment extends AbstractFulfillmentProviderService {
  static identifier = "guide-calculated";
  async getFulfillmentOptions(): Promise<any[]> {
    return [{ id: "guide-calculated", name: "Synthetic calculated delivery" }];
  }
  async validateOption(): Promise<boolean> {
    return true;
  }
  async validateFulfillmentData(_option: any, data: any): Promise<any> {
    return data;
  }
  async canCalculate(): Promise<boolean> {
    return true;
  }
  async calculatePrice(): Promise<any> {
    return { calculated_amount: 7, is_calculated_price_tax_inclusive: false };
  }
  async createFulfillment(data: any): Promise<any> {
    return { data, labels: [] };
  }
  async cancelFulfillment(): Promise<any> {
    return {};
  }
  async createReturnFulfillment(): Promise<any> {
    return { data: {}, labels: [] };
  }
}
export default ModuleProvider(Modules.FULFILLMENT, {
  services: [GuideFulfillment],
});

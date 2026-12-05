import {
  AbstractPaymentProvider,
  ModuleProvider,
  Modules,
  PaymentActions,
  PaymentSessionStatus,
} from "@medusajs/framework/utils";
class GuidePayment extends AbstractPaymentProvider {
  static identifier = "guide-deferred";
  constructor(container: any, options: any) {
    super(container, options);
  }
  async initiatePayment(input: any): Promise<any> {
    return {
      id: `synthetic-${input.context?.idempotency_key ?? Date.now()}`,
      data: { ...input.data, simulation: true },
      status: PaymentSessionStatus.PENDING_AUTHORIZATION,
    };
  }
  async authorizePayment(input: any): Promise<any> {
    return {
      data: { ...input.data, simulation: true },
      status: PaymentSessionStatus.AUTHORIZED,
    };
  }
  async getPaymentStatus(): Promise<any> {
    return { status: PaymentSessionStatus.AUTHORIZED };
  }
  async retrievePayment(input: any): Promise<any> {
    return { ...input.data };
  }
  async updatePayment(input: any): Promise<any> {
    return { data: { ...input.data } };
  }
  async deletePayment(input: any): Promise<any> {
    return { data: { ...input.data } };
  }
  async capturePayment(input: any): Promise<any> {
    return { data: { ...input.data } };
  }
  async refundPayment(input: any): Promise<any> {
    return { data: { ...input.data } };
  }
  async cancelPayment(input: any): Promise<any> {
    return { data: { ...input.data } };
  }
  async getWebhookActionAndData(): Promise<any> {
    return { action: PaymentActions.NOT_SUPPORTED };
  }
}
export default ModuleProvider(Modules.PAYMENT, { services: [GuidePayment] });

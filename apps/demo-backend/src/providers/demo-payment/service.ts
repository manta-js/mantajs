import { randomUUID } from "node:crypto";
import {
  AbstractPaymentProvider,
  PaymentSessionStatus,
  PaymentActions,
} from "@medusajs/framework/utils";
export class DemoCardProvider extends AbstractPaymentProvider {
  static identifier = "demo-card";
  constructor(container: any, options: any) {
    super(container, options);
  }
  async initiatePayment(input: any): Promise<any> {
    return {
      id: randomUUID(),
      data: { ...input.data, simulation: true },
      status: PaymentSessionStatus.PENDING,
    };
  }
  async authorizePayment(input: any): Promise<any> {
    return {
      data: { ...input.data, simulation: true },
      status:
        input.data?.outcome === "declined"
          ? PaymentSessionStatus.ERROR
          : PaymentSessionStatus.AUTHORIZED,
    };
  }
  async getPaymentStatus(input: any): Promise<any> {
    return {
      status:
        input.data?.outcome === "declined"
          ? PaymentSessionStatus.ERROR
          : PaymentSessionStatus.AUTHORIZED,
    };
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
export class DemoBankProvider extends DemoCardProvider {
  static identifier = "demo-bank";
  async authorizePayment(input: any): Promise<any> {
    return {
      data: {
        ...input.data,
        simulation: true,
        reference: input.data?.reference,
      },
      status: PaymentSessionStatus.PENDING_AUTHORIZATION,
    };
  }
  async getPaymentStatus(): Promise<any> {
    return { status: PaymentSessionStatus.PENDING_AUTHORIZATION };
  }
}

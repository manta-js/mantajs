import { MedusaError, MedusaService } from "@medusajs/framework/utils";
import { DeliveryRequest } from "./models/delivery-request";

import type { RenderedCommercialEmail } from "../../negotiation/lib/transactional-templates";
export interface OfferEmailContext {
  readonly company_id: string;
  readonly proposition_id: string;
  readonly revision: number;
}
/** Trusted backend rendering only. Recipient and idempotency remain server-owned. */
export type DeliveryOptions = {
  email?: {
    enabled: true;
    template: string;
    render?: (
      context: OfferEmailContext,
    ) => RenderedCommercialEmail | Promise<RenderedCommercialEmail>;
  };
};

export default class OfferDeliveryService extends MedusaService({
  DeliveryRequest,
}) {
  private readonly deliveryOptions: DeliveryOptions;
  constructor(container: any, options: DeliveryOptions = {}) {
    super(container);
    this.deliveryOptions = options;
  }

  async emailContent(
    context: OfferEmailContext,
  ): Promise<RenderedCommercialEmail | null> {
    const render = this.deliveryOptions.email?.render;
    if (!render) return null;
    const result = await render(Object.freeze({ ...context }));
    if (
      !result ||
      typeof result.subject !== "string" ||
      !result.subject.trim() ||
      result.subject.length > 998 ||
      /[\r\n]/.test(result.subject) ||
      typeof result.html !== "string" ||
      typeof result.text !== "string" ||
      result.html.length > 1_048_576 ||
      result.text.length > 1_048_576
    ) {
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        "Invalid commercial email content",
      );
    }
    return { subject: result.subject, html: result.html, text: result.text };
  }

  async emailTemplate(): Promise<string | null> {
    const email = this.deliveryOptions.email;
    return email?.enabled === true &&
      typeof email.template === "string" &&
      email.template.trim()
      ? email.template.trim()
      : null;
  }
}

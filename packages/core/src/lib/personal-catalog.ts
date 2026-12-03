import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
export function personalCatalog(handler: (req: any, res: any) => Promise<any>) {
  return async (req: MedusaRequest, res: MedusaResponse) => {
    const request = req as any;
    if (request.pricingContext) {
      const requested = req.query.sales_channel_id;
      const channels =
        requested === undefined
          ? request.publishable_key_context?.sales_channel_ids
          : Array.isArray(requested)
            ? requested
            : [requested];
      request.pricingContext = {
        ...request.pricingContext,
        commerce_type: "b2c",
        ...(channels?.length === 1 ? { sales_channel_id: channels[0] } : {}),
      };
    }
    return handler(req, res);
  };
}

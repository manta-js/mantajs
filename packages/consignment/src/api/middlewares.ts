import { CreateCountSchema, ExplainCountSchema } from "../lib/count-input";
import { CreateSalesSchema } from "../lib/sales-input";
import {
  authenticate,
  defineMiddlewares,
  validateAndTransformBody,
} from "@medusajs/framework/http";
import {
  coordinateNativeLevels,
  coordinateNativeOrderFulfillment,
} from "../lib/native-stock-coordinator";
import { z } from "@medusajs/framework/zod";
import {
  CreateRequestSchema,
  EmptyActionSchema,
  RejectRequestSchema,
} from "../lib/request-input";
export const AttachStoreSchema = z
  .object({
    company_id: z.string().trim().min(1).max(200),
    stock_location_id: z.string().trim().min(1).max(200),
  })
  .strict();
export type AttachStoreSchema = z.infer<typeof AttachStoreSchema>;
export default defineMiddlewares({
  routes: [
    {
      matcher: "/admin/consignment/counts",
      method: "POST",
      middlewares: [validateAndTransformBody(CreateCountSchema)],
    },
    {
      matcher: "/admin/consignment/counts/:id/validate",
      method: "POST",
      middlewares: [validateAndTransformBody(EmptyActionSchema)],
    },
    {
      matcher: "/admin/consignment/counts/:id/explain",
      method: "POST",
      middlewares: [validateAndTransformBody(ExplainCountSchema)],
    },
    {
      matcher: "/admin/consignment/returns",
      method: "POST",
      middlewares: [validateAndTransformBody(CreateRequestSchema)],
    },
    {
      matcher: "/admin/consignment/returns/:id/prepare",
      method: "POST",
      middlewares: [
        validateAndTransformBody(
          z
            .object({ target_location_id: z.string().min(1).optional() })
            .strict(),
        ),
      ],
    },
    ...["ship", "receive"].map((action) => ({
      matcher: `/admin/consignment/returns/:id/${action}`,
      method: "POST" as const,
      middlewares: [validateAndTransformBody(EmptyActionSchema)],
    })),
    {
      matcher: "/admin/consignment/sales-reports",
      method: "POST",
      middlewares: [validateAndTransformBody(CreateSalesSchema)],
    },
    {
      matcher: "/admin/consignment/sales-reports/:id/validate",
      method: "POST",
      middlewares: [validateAndTransformBody(EmptyActionSchema)],
    },
    // Keep native route validation, policies, handlers and response shapes intact.
    ...[
      {
        matcher: "/admin/inventory-items/location-levels/batch",
        method: "POST" as const,
      },
      {
        matcher: "/admin/inventory-items/:id/location-levels",
        method: "POST" as const,
      },
      {
        matcher: "/admin/inventory-items/:id/location-levels/batch",
        method: "POST" as const,
      },
      {
        matcher: "/admin/inventory-items/:id/location-levels/:location_id",
        method: ["POST", "DELETE"] as ("POST" | "DELETE")[],
      },
      { matcher: "/admin/inventory-items/:id", method: "DELETE" as const },
    ].map((route) => ({
      ...route,
      middlewares: [
        authenticate("user", ["session", "bearer", "api-key"]),
        coordinateNativeLevels,
      ],
    })),
    ...[
      "/admin/orders/:id/fulfillments",
      "/admin/orders/:id/fulfillments/:fulfillment_id/cancel",
    ].map((matcher) => ({
      matcher,
      method: "POST" as const,
      middlewares: [
        authenticate("user", ["session", "bearer", "api-key"]),
        coordinateNativeOrderFulfillment,
      ],
    })),
    {
      matcher: "/admin/consignment*",
      middlewares: [authenticate("user", ["session", "bearer", "api-key"])],
    },
    {
      matcher: "/admin/consignment/stores",
      method: "POST",
      middlewares: [validateAndTransformBody(AttachStoreSchema)],
    },
    {
      matcher: "/admin/consignment/requests",
      method: "POST",
      middlewares: [validateAndTransformBody(CreateRequestSchema)],
    },
    ...["submit", "approve", "cancel", "ship", "receive"].map((action) => ({
      matcher: `/admin/consignment/requests/:id/${action}`,
      method: "POST" as const,
      middlewares: [validateAndTransformBody(EmptyActionSchema)],
    })),
    {
      matcher: "/admin/consignment/requests/:id/prepare",
      method: "POST",
      middlewares: [
        validateAndTransformBody(
          z
            .object({ source_location_id: z.string().min(1).optional() })
            .strict(),
        ),
      ],
    },
    {
      matcher: "/admin/consignment/requests/:id/reject",
      method: "POST",
      middlewares: [validateAndTransformBody(RejectRequestSchema)],
    },
  ],
});

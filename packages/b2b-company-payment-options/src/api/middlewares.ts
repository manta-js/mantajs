import { defineMiddlewares, authenticate } from "@medusajs/framework/http";
import { fulfillmentPaymentPolicy } from "../lib/fulfillment-policy";
import { cartPaymentPolicy } from "../lib/cart-policy";
import { nativePaymentGuard } from "../lib/native-payment-guard";
const noStore = (_req: any, res: any, next: any) => {
  res.setHeader("Cache-Control", "private, no-store");
  next();
};
export default defineMiddlewares({
  routes: [
    {
      matcher:
        "/store/b2b/companies/:company_id/carts/:cart_id/bank-transfer-proof*",
      bodyParser: { sizeLimit: "8mb" },
      middlewares: [authenticate("customer", ["session", "bearer"]), noStore],
    },
    {
      matcher: "/admin/b2b/bank-transfer-settings",
      middlewares: [
        authenticate("user", ["session", "bearer", "api-key"]),
        noStore,
      ],
    },
    {
      matcher: "/store/b2b/companies/:company_id/bank-transfer-settings",
      middlewares: [authenticate("customer", ["session", "bearer"]), noStore],
    },
    {
      matcher:
        "/admin/b2b/companies/:company_id/orders/:order_id/bank-transfer*",
      middlewares: [
        authenticate("user", ["session", "bearer", "api-key"]),
        noStore,
      ],
    },
    {
      matcher:
        "/store/b2b/companies/:company_id/orders/:order_id/bank-transfer*",
      bodyParser: { sizeLimit: "8mb" },
      middlewares: [authenticate("customer", ["session", "bearer"]), noStore],
    },
    ...[
      "/admin/b2b/payment-catalog",
      "/admin/b2b/companies/:company_id/payment-overrides",
      "/admin/b2b/companies/:company_id/orders/:order_id/payment-overrides",
    ].map((matcher) => ({
      matcher,
      middlewares: [
        authenticate("user", ["session", "bearer", "api-key"]),
        noStore,
      ],
    })),
    { matcher: "/store/*", middlewares: [nativePaymentGuard] },
    ...["/admin/orders/*", "/admin/b2b/orders/*"].map((matcher) => ({
      matcher,
      middlewares: [fulfillmentPaymentPolicy],
    })),
    {
      matcher: "/admin/b2b/payment-term-templates",
      middlewares: [
        authenticate("user", ["session", "bearer", "api-key"]),
        noStore,
      ],
    },
    {
      matcher:
        "/admin/b2b/companies/:company_id/orders/:order_id/payment-schedule*",
      middlewares: [
        authenticate("user", ["session", "bearer", "api-key"]),
        noStore,
      ],
    },
    {
      matcher:
        "/store/b2b/companies/:company_id/orders/:order_id/payment-schedule*",
      middlewares: [authenticate("customer", ["session", "bearer"]), noStore],
    },
    {
      matcher: "/admin/b2b/companies/:company_id/payment-options",
      middlewares: [
        authenticate("user", ["session", "bearer", "api-key"]),
        noStore,
      ],
    },
    {
      matcher: "/store/b2b/companies/:company_id/payment-options",
      middlewares: [authenticate("customer", ["session", "bearer"]), noStore],
    },
    {
      matcher: "/store/b2b/companies/:company_id/carts/*",
      middlewares: [
        authenticate("customer", ["session", "bearer"]),
        cartPaymentPolicy,
      ],
    },
  ],
});

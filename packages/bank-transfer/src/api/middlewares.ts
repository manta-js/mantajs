import { defineMiddlewares, authenticate } from "@medusajs/framework/http";
import { MedusaError } from "@medusajs/framework/utils";
import { completeBankCart } from "../lib/complete-route";
import { bankFulfillmentGate } from "../lib/fulfillment-gate";
import {
  nativeCart,
  getPersonalResource,
  isBankProvider,
} from "../lib/bank-transfer";
const noStore = (_req: any, res: any, next: any) => {
  res.setHeader("Cache-Control", "private, no-store");
  next();
};
export default defineMiddlewares({
  routes: [
    ...["/admin/bank-transfer-settings", "/admin/bank-transfers*"].map(
      (matcher) => ({
        matcher,
        middlewares: [
          authenticate("user", ["session", "bearer", "api-key"]),
          noStore,
        ],
      }),
    ),
    ...["/store/bank-transfer-settings", "/store/bank-transfers*"].map(
      (matcher) => ({
        matcher,
        bodyParser: { sizeLimit: "8mb" },
        middlewares: [authenticate("customer", ["session", "bearer"]), noStore],
      }),
    ),
    {
      matcher: "/store/carts/:id/complete",
      middlewares: [
        async (req: any, res: any, next: any) => {
          const cart = await nativeCart(req.scope, req.params.id);
          if (cart.metadata?.b2b_context) {
            if (req.scope.hasRegistration("b2b_core")) return next();
            throw new MedusaError(
              MedusaError.Types.FORBIDDEN,
              "Use the company-scoped bank transfer API",
            );
          }
          if (
            !cart.payment_collection?.payment_sessions?.some(
              (s: any) =>
                isBankProvider(s.provider_id) &&
                [
                  "pending",
                  "requires_more",
                  "authorized",
                  "captured",
                  "pending_authorization",
                ].includes(s.status),
            )
          )
            return next();
          return authenticate("customer", ["session", "bearer"])(
            req,
            res,
            (error?: unknown) => {
              if (error) return next(error);
              void getPersonalResource(
                req.scope,
                "cart",
                cart.id,
                req.auth_context?.actor_id,
              )
                .then(() => completeBankCart(req, res))
                .catch(next);
            },
          );
        },
      ],
    },
    // The B2B dashboard prepares Company orders under /admin/b2b/orders.
    ...["/admin/orders/*", "/admin/b2b/orders/*"].map((matcher) => ({
      matcher,
      middlewares: [bankFulfillmentGate],
    })),
  ],
});

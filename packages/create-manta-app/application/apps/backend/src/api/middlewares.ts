import { registerDocumentCommerceBridge } from "./middlewares/document-commerce-access"
import {
  configureStoreSearch,
  defineMiddlewares,
  authenticate,
} from "@medusajs/framework/http"
import { applicationMiddlewareRoutes } from "../lib/application-middlewares"
import { registerBankTransferBridge } from "./middlewares/bank-transfer-access"
import { enforceCommercePolicy } from "./middlewares/commerce-policy"
import { guardCartLineItemIntentRunner } from "./middlewares/cart-line-item-intents"

// The product index declares filterable `status` and `sales_channel_ids`, so
// the route narrows it to published products in the key's sales channels.
export default defineMiddlewares({
  routes: [
    ...applicationMiddlewareRoutes(),
    ...["/admin/manta/documents", "/admin/b2b/documents"].map(matcher => ({
      matcher,
      method: ["GET", "HEAD", "POST", "DELETE"] as ("GET" | "HEAD" | "POST" | "DELETE")[],
      middlewares: [registerDocumentCommerceBridge],
    })),
    {
      // String-prefix middleware runs before the plugin's terminal Admin route.
      // Register only the bridge, never the customer Store commerce policy.
      matcher: "/admin/bank-transfers",
      method: ["GET", "HEAD", "POST"],
      middlewares: [registerBankTransferBridge],
    },
    {
      matcher: "/admin/b2b/bank-transfers",
      method: ["GET", "HEAD", "POST"],
      middlewares: [registerBankTransferBridge],
    },
    {
      matcher: /^\/admin\/workflows-executions\/[^/]+\/(?:run|steps\/(?:success|failure))\/?$/i,
      method: ["POST"],
      middlewares: [guardCartLineItemIntentRunner],
    },
    {
      matcher: "/store/carts/:id/line-item-intents",
      method: ["POST"],
      middlewares: [authenticate("customer", ["session", "bearer"], { allowUnauthenticated: true })],
    },
    {
      // A global string prefix is registered before Core's deeper middleware.
      // Root RegExp matchers are sorted later, after terminal native handlers.
      matcher: "/store",
      middlewares: [enforceCommercePolicy],
    },
    {
      method: ["POST"],
      matcher: "/store/search",
      middlewares: [
        configureStoreSearch({
          allowed_indexes: {
            product: true,
          },
        }),
      ],
    },
  ],
})

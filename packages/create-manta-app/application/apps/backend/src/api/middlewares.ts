import {
  configureStoreSearch,
  defineMiddlewares,
} from "@medusajs/framework/http"
import { applicationMiddlewareRoutes } from "../lib/application-middlewares"
import { enforceCommercePolicy } from "./middlewares/commerce-policy"

// The product index declares filterable `status` and `sales_channel_ids`, so
// the route narrows it to published products in the key's sales channels.
export default defineMiddlewares({
  routes: [
    ...applicationMiddlewareRoutes(),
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

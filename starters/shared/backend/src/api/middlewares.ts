import { defineMiddlewares, authenticate } from "@medusajs/framework/http";
import { starterPolicy } from "../lib/starter";
export default defineMiddlewares({
  routes: [
    {
      matcher: "/store/*",
      middlewares: [
        authenticate("customer", ["session", "bearer"], {
          allowUnauthenticated: true,
        }),
        starterPolicy,
      ],
    },
  ],
});

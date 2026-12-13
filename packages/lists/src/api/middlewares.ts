import { authenticate, defineMiddlewares } from "@medusajs/framework/http";
import { authorizeAdmin } from "@mantajs/core/lib/authorize-admin";
import { guardListCartIntentRunner } from "../lib/cart-intents";
export default defineMiddlewares({
  routes: [
    { matcher: /^\/admin\/workflows-executions\/[^/]+\/(?:run|steps\/(?:success|failure))\/?$/i, method: ["POST"], middlewares: [guardListCartIntentRunner] },
    {
      matcher: "/admin/lists*",
      method: ["GET"],
      middlewares: [
        authenticate("user", ["session", "bearer"]),
        authorizeAdmin([{ resource: "store", operation: "read" }]),
      ],
    },
    {
      matcher: "/admin/lists/personal-owners*",
      method: ["GET"],
      middlewares: [authorizeAdmin([{ resource: "customer", operation: "read" }])],
    },
    {
      matcher: "/admin/lists*",
      method: ["POST", "DELETE"],
      middlewares: [
        authenticate("user", ["session", "bearer"]),
        authorizeAdmin([{ resource: "store", operation: "update" }]),
      ],
    },
    {
      matcher: "/store/lists",
      middlewares: [authenticate("customer", ["session", "bearer"])],
    },
    {
      matcher: "/store/lists/*",
      middlewares: [authenticate("customer", ["session", "bearer"])],
    },
    {
      matcher: "/store/list-templates*",
      middlewares: [authenticate("customer", ["session", "bearer"])],
    },
    {
      matcher: "/store/b2b/companies/:company_id/lists*",
      middlewares: [authenticate("customer", ["session", "bearer"])],
    },
    {
      matcher: "/store/b2b/companies/:company_id/list-templates*",
      middlewares: [authenticate("customer", ["session", "bearer"])],
    },
  ],
});

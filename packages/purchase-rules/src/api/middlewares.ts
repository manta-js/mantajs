import { authenticate, defineMiddlewares } from "@medusajs/framework/http";
import { authorizePurchaseRulesAdmin } from "../lib/authorize-admin";
import { guardPurchaseRulesWorkflow } from "../lib/workflow-http";
export default defineMiddlewares({
  routes: [
    {
      matcher:
        /^\/admin\/workflows-executions\/[^/]+\/(?:run|steps\/(?:success|failure))\/?$/i,
      method: ["POST"],
      middlewares: [guardPurchaseRulesWorkflow],
    },
    {
      matcher: "/admin/b2b/purchase-rules/settings",
      method: ["GET"],
      middlewares: [
        authenticate("user", ["session", "bearer", "api-key"]),
        authorizePurchaseRulesAdmin([{ resource: "store", operation: "read" }]),
      ],
    },
    {
      matcher: "/admin/b2b/purchase-rules/settings",
      method: ["POST"],
      middlewares: [
        authenticate("user", ["session", "bearer", "api-key"]),
        authorizePurchaseRulesAdmin([
          { resource: "store", operation: "update" },
        ]),
      ],
    },
    {
      matcher: "/admin/b2b/purchase-rules",
      method: ["GET"],
      middlewares: [
        authenticate("user", ["session", "bearer", "api-key"]),
        authorizePurchaseRulesAdmin([{ resource: "store", operation: "read" }]),
      ],
    },
    {
      matcher: "/admin/b2b/purchase-rules",
      method: ["POST"],
      middlewares: [
        authenticate("user", ["session", "bearer", "api-key"]),
        authorizePurchaseRulesAdmin([
          { resource: "store", operation: "update" },
        ]),
      ],
    },
    {
      matcher: "/admin/b2b/purchase-rule-lists",
      method: ["GET"],
      middlewares: [
        authenticate("user", ["session", "bearer", "api-key"]),
        authorizePurchaseRulesAdmin([{ resource: "store", operation: "read" }]),
      ],
    },
    {
      matcher: "/admin/b2b/purchase-rule-lists",
      method: ["POST"],
      middlewares: [
        authenticate("user", ["session", "bearer", "api-key"]),
        authorizePurchaseRulesAdmin([
          { resource: "store", operation: "update" },
        ]),
      ],
    },
    {
      matcher: "/store/b2b/companies/:company_id/purchase-rules",
      method: ["GET"],
      middlewares: [authenticate("customer", ["session", "bearer"])],
    },
    {
      matcher: "/store/b2b/companies/:company_id/carts/:cart_id/purchase-rules",
      method: ["GET"],
      middlewares: [authenticate("customer", ["session", "bearer"])],
    },
  ],
});

import { guardOfferDocumentWorkflow } from "./lib/workflow-http";
import { authorizeAdmin } from "../lib/authorize-admin";
import type { MiddlewareRoute } from "@medusajs/framework/http";
import { propositionGuard } from "./lib/guard";
import { nativeNegotiationMiddlewares } from "./lib/native-api";
import { excludeNegotiatingDrafts } from "./lib/admin-commercial";
export const negotiationMiddlewares: { routes: MiddlewareRoute[] } = {
  routes: [
    {
      matcher:
        /^\/admin\/workflows-executions\/[^/]+\/(?:run|steps\/(?:success|failure))\/?$/i,
      method: ["POST"],
      middlewares: [guardOfferDocumentWorkflow],
    },
    ...nativeNegotiationMiddlewares,
    {
      matcher: /^\/admin\/b2b\/sales-proposals\/[^/]+\/convert-to-order\/?$/i,
      method: ["POST"],
      middlewares: [authorizeAdmin([{ resource: "order", operation: "create" }, { resource: "order", operation: "update" }])],
    },
    {
      matcher:
        /^\/admin\/b2b\/(?:companies\/[^/]+\/(?:propositions|quotes|cart-transfers)|sales-proposals|quote-requests|negotiations)(?:\/|$)/i,
      method: ["GET"],
      middlewares: [authorizeAdmin([{ resource: "order", operation: "read" }])],
    },
    {
      matcher:
        /^\/admin\/b2b\/(?:companies\/[^/]+\/(?:propositions|quotes|cart-transfers)|sales-proposals|quote-requests|negotiations)(?:\/|$)/i,
      method: ["POST", "DELETE"],
      middlewares: [
        authorizeAdmin([{ resource: "order", operation: "update" }]),
      ],
    },
    {
      matcher:
        /^\/admin\/b2b\/companies\/[^/]+\/(?:propositions|quotes|cart-transfers)\/?$/i,
      method: ["POST"],
      middlewares: [
        authorizeAdmin([{ resource: "order", operation: "create" }]),
      ],
    },
    {
      matcher: "/admin/b2b/quote-settings",
      method: ["GET"],
      middlewares: [authorizeAdmin([{ resource: "store", operation: "read" }])],
    },
    {
      matcher: "/admin/b2b/quote-settings",
      method: ["POST"],
      middlewares: [
        authorizeAdmin([{ resource: "store", operation: "update" }]),
      ],
    },
    {
      matcher: "/admin/b2b/draft-orders",
      method: ["GET"],
      middlewares: [excludeNegotiatingDrafts],
    },
    { matcher: "/store/*", middlewares: [propositionGuard] },
    { matcher: "/admin/*", middlewares: [propositionGuard] },
  ],
};

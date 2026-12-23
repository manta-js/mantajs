import { authenticate, defineMiddlewares } from "@medusajs/framework/http";
export default defineMiddlewares({
  routes: [
    "approval-policies",
    "approvals",
    "approvals/:id",
    "carts/:id/approval",
    "draft-orders/:id/approval",
  ].map((path) => ({
    matcher: "/store/b2b/" + path,
    middlewares: [authenticate("customer", ["session", "bearer"])],
  })),
});

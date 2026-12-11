import { authenticate, defineMiddlewares, type MiddlewareRoute } from "@medusajs/framework/http";
import { authorizeAdmin } from "@mantajs/core/lib/authorize-admin";

const RESOURCE = "company_credit_account";
const admin = authenticate("user", ["session", "bearer", "api-key"]);

const route = (
  matcher: string,
  method: "GET" | "POST",
  operation: "read" | "create" | "update",
): MiddlewareRoute => ({
  matcher,
  method: [method],
  middlewares: [admin, authorizeAdmin([{ resource: RESOURCE, operation }])],
});

// Store routes live under /store/b2b, already authenticated as customers by
// @mantajs/core; every handler still rechecks the customer actor and the active buyer.
export default defineMiddlewares({
  routes: [
    route("/admin/company-credits", "GET", "read"),
    route("/admin/company-credits", "POST", "create"),
    route("/admin/company-credits/:id", "GET", "read"),
    route("/admin/company-credits/:id", "POST", "update"),
    route("/admin/company-credits/:id/transactions", "GET", "read"),
    route("/admin/company-credits/:id/transactions", "POST", "update"),
  ],
});

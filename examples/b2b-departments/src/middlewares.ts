import { authenticate, defineMiddlewares } from "@medusajs/framework/http";
import { MedusaError } from "@medusajs/framework/utils";
import { guardDepartmentCart } from "./handlers";
export default defineMiddlewares({
  routes: [
    {
      matcher: "/store/department-b2b/*",
      middlewares: [authenticate("customer", ["session", "bearer"])],
    },
    {
      matcher: "/store/b2b/companies/:company_id/carts",
      method: ["GET", "POST"],
      middlewares: [
        () => {
          throw new MedusaError(
            MedusaError.Types.FORBIDDEN,
            "Use the department-scoped cart route",
          );
        },
      ],
    },
    {
      matcher: /^\/store\/b2b\/companies\/([^/]+)\/carts\/([^/]+)(?:\/.*)?$/i,
      method: ["GET", "POST", "DELETE", "PUT", "PATCH"],
      middlewares: [
        (req, res, next) => {
          req.params.company_id = req.params["0"];
          req.params.cart_id = req.params["1"];
          return guardDepartmentCart(req, res, next);
        },
      ],
    },
  ],
});

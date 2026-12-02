import { authenticate, defineMiddlewares } from "@medusajs/framework/http";
import { MedusaError } from "@medusajs/framework/utils";
import { guardOwnOrder } from "./handlers";
const refuseSharedList = () => {
  throw new MedusaError(
    MedusaError.Types.FORBIDDEN,
    "Use the own-order history or export",
  );
};
export default defineMiddlewares({
  routes: [
    {
      matcher: "/store/own-b2b/*",
      middlewares: [authenticate("customer", ["session", "bearer"])],
    },
    {
      matcher: "/store/b2b/companies/:company_id/orders",
      method: ["GET"],
      middlewares: [refuseSharedList],
    },
    {
      matcher: "/store/b2b/companies/:company_id/orders/export",
      method: ["GET"],
      middlewares: [refuseSharedList],
    },
    {
      matcher: /^\/store\/b2b\/companies\/([^/]+)\/orders\/([^/]+)(?:\/.*)?$/i,
      method: ["GET", "POST", "DELETE", "PUT", "PATCH"],
      middlewares: [
        (req, res, next) => {
          req.params.company_id = req.params["0"];
          req.params.order_id = req.params["1"];
          return guardOwnOrder(req, res, next);
        },
      ],
    },
  ],
});

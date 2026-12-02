import { authenticate, defineMiddlewares } from "@medusajs/framework/http";
import { MedusaError } from "@medusajs/framework/utils";
import { guardPrivateCart } from "./handlers";

export default defineMiddlewares({
  routes: [
    {
      matcher: "/store/private-b2b/*",
      middlewares: [authenticate("customer", ["session", "bearer"])],
    },
    {
      matcher: "/store/b2b/companies/:company_id/carts",
      method: ["GET"],
      middlewares: [
        () => {
          throw new MedusaError(
            MedusaError.Types.FORBIDDEN,
            "Use the private-cart list",
          );
        },
      ],
    },
    {
      matcher: /^\/store\/b2b\/companies\/([^/]+)\/carts\/([^/]+)(?:\/.*)?$/i,
      method: ["GET", "POST", "DELETE", "PUT", "PATCH"],
      middlewares: [
        (req, res, next) => {
          // Express regex parameters are positional. Preserve Core's named parameters for its handler.
          req.params.company_id = req.params["0"];
          req.params.cart_id = req.params["1"];
          return guardPrivateCart(req, res, next);
        },
      ],
    },
  ],
});

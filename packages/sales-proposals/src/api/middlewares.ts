import { defineMiddlewares } from "@medusajs/framework/http";
import { negotiationMiddlewares } from "../negotiation/middlewares";
export default defineMiddlewares(negotiationMiddlewares);

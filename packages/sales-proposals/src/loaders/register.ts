import type { LoaderOptions } from "@medusajs/framework/types";
import { registerNegotiationFeature } from "@mantajs/core/negotiation";
export default function register({ container }: Pick<LoaderOptions, "container">) {
  registerNegotiationFeature(container, "sales-proposals");
}

import type { LoaderOptions } from "@medusajs/framework/types";
import { registerB2BExtension } from "@mantajs/core/extensions";
import { purchaseRulesExtension } from "../extensions";
/** Installation fails closed when Core or the configured module is unavailable. */
export default function purchaseRulesLoader({
  container,
}: Pick<LoaderOptions, "container">) {
  container.resolve("purchase_rules");
  registerB2BExtension(container, purchaseRulesExtension());
}

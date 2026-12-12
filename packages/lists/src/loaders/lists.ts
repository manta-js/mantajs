import type { LoaderOptions } from "@medusajs/framework/types";
import { registerB2BExtension } from "@mantajs/core/extensions";
import { listsExtension } from "../extensions";
export default function loader({
  container,
}: Pick<LoaderOptions, "container">) {
  container.resolve("lists");
  registerB2BExtension(container, listsExtension());
}

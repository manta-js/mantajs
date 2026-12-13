import type { LoaderOptions } from "@medusajs/framework/types";
import { registerB2BExtension } from "@mantajs/core/extensions";
import { createApprovalsExtension } from "../extensions";
/** Fail installation closed if Core or the native Approval module is absent. */
export default function approvalsLoader({ container }: Pick<LoaderOptions, "container">) {
  container.resolve("approval");
  registerB2BExtension(container, createApprovalsExtension());
}

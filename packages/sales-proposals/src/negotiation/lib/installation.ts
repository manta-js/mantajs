import { MedusaError } from "@medusajs/framework/utils";

export function assertNegotiationInstallation(plugins: readonly unknown[]) {
  for (const plugin of plugins) {
    const name =
      typeof plugin === "string"
        ? plugin
        : plugin && typeof plugin === "object" && "resolve" in plugin
          ? plugin.resolve
          : null;
    if (name === "@b2b/proposition-management" || name === "@mantajs/quotation")
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        "Remove legacy proposal plugins before installing @mantajs/sales-proposals. Keep the existing tables and migration journals.",
      );
  }
}

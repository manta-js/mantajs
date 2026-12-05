import { MedusaError } from "@medusajs/framework/utils";

/** Core owns the persisted modules from 1.0.3. Never register the old owner too. */
export function assertNegotiationInstallation(plugins: readonly unknown[]) {
  for (const plugin of plugins) {
    const name =
      typeof plugin === "string"
        ? plugin
        : plugin && typeof plugin === "object" && "resolve" in plugin
          ? plugin.resolve
          : null;
    if (name === "@b2b/proposition-management")
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        "Core 1.0.3 already provides negotiation. Remove @b2b/proposition-management from plugins; keep its existing database tables and migrations.",
      );
  }
}

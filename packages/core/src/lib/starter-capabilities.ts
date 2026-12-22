import type { MedusaContainer } from "@medusajs/framework/types";
import type { B2BExtension } from "../extensions/types";
import { MedusaError } from "@medusajs/framework/utils";
import { readCommerceSettings, type CommerceMode } from "./commerce-settings";
import { draftOwner } from "./draft-owner";
import type B2BCoreService from "../modules/b2b-core/service";
export type CapabilityScope = {
  resolve<T>(name: string): T;
  hasRegistration?(name: string): boolean;
};
export type ExtensionCapability = {
  installed: true;
  read: true;
  canInitiate: boolean;
  enabled: boolean;
};
type CapabilityReader = {
  extensions?(
    scope: CapabilityScope,
  ): Promise<Record<string, ExtensionCapability>>;
  addons?(scope: CapabilityScope): Promise<Record<string, unknown>>;
};

/** Installation and initiation are separate: disabling creation keeps history.
 * These installation-wide flags grant no actor or Company permission.
 * Runtime failures deliberately propagate; an outage is not plugin absence.
 */
export async function starterCapabilities(
  scope: CapabilityScope,
  mode: CommerceMode,
  reader: CapabilityReader,
) {
  return {
    version: 1 as const,
    mode,
    core: true as const,
    ...(reader.addons ? await reader.addons(scope) : {}),
    ...(reader.extensions
      ? { extensions: await reader.extensions(scope) }
      : {}),
  };
}

/** Public installation-wide bootstrap. No identity, Company or authorization data. */
export async function readStarterCapabilities(scope: CapabilityScope) {
  const { mode } = await readCommerceSettings(
    scope.resolve<B2BCoreService>("b2b_core"),
  );
  return starterCapabilities(scope, mode, {
    extensions: readExtensionCapabilities,
  });
}

/** Generic installation metadata. Optional plugins own their state and enforce access
 * independently; no Company identity, quota, or actor permission is published here. */
export async function readExtensionCapabilities(
  scope: CapabilityScope,
): Promise<Record<string, ExtensionCapability>> {
  const { extensions } = scope.resolve<{
    extensions: { list(): readonly B2BExtension[] };
  }>("b2b_core");
  if (!extensions || typeof extensions.list !== "function")
    throw new MedusaError(
      MedusaError.Types.UNEXPECTED_STATE,
      "The Core extension registry is unavailable",
    );
  const result: Record<string, ExtensionCapability> = {};
  for (const extension of extensions.list()) {
    const feature = extension.feature;
    if (!feature) continue;
    const enabled = feature.isEnabled
      ? await feature.isEnabled({ container: scope as MedusaContainer })
      : true;
    if (typeof enabled !== "boolean")
      throw new MedusaError(
        MedusaError.Types.UNEXPECTED_STATE,
        "Invalid extension capability",
      );
    result[feature.key] = {
      installed: true,
      read: true,
      canInitiate: enabled,
      enabled,
    };
  }
  const owner = draftOwner(scope as MedusaContainer);
  if (owner) {
    const flags = await owner.capabilities(scope as MedusaContainer);
    if (
      Object.hasOwn(result, owner.id) ||
      Object.values(flags).some((v) => typeof v !== "boolean")
    )
      throw new MedusaError(
        MedusaError.Types.UNEXPECTED_STATE,
        "Invalid draft owner capability",
      );
    result[owner.id] = { ...flags, installed: true, read: true };
  }
  return result;
}

import type { CapabilityScope } from "./starter-capabilities";
type Extension = {
  id: string;
  feature?: {
    key: string;
    isEnabled?: (ctx: {
      container: CapabilityScope;
    }) => boolean | Promise<boolean>;
  };
};
type Load = (name: string) => Record<string, unknown>;
/** Only an explicitly absent registration means absent. Resolving a registered
 * module/reading its settings must throw on failure, never invent a false flag. */
export async function addonCapabilities(
  scope: CapabilityScope,
  load: Load = (id) => require(id),
) {
  if (typeof scope.hasRegistration !== "function")
    throw new Error("Capability scope requires registration inspection");
  const core = scope.resolve<{ extensions: { list(): readonly Extension[] } }>(
    "b2b_core",
  );
  const extensions = core.extensions.list();
  const read = async (module: string, key: string) => {
    const installed = scope.hasRegistration!(module);
    if (installed) scope.resolve(module);
    const extension = extensions.find((e) => e.feature?.key === key);
    if (installed !== !!extension)
      throw new Error(
        `${key} module and Core extension registrations disagree`,
      );
    const enabled =
      installed &&
      !!extension &&
      (extension.feature?.isEnabled
        ? await extension.feature.isEnabled({ container: scope })
        : true);
    if (typeof enabled !== "boolean")
      throw new Error(`Invalid ${key} capability`);
    return { installed, read: installed, enabled, canInitiate: enabled };
  };
  const purchaseRules = await read("purchase_rules", "purchase-rules");
  const companyCredit = await read("companyCredit", "company-credit");
  const bankBase = await read("bank_transfer", "bank-transfer");
  let bankTransfer = {
    ...bankBase,
    registered: false,
    configured: false,
    available: false,
    provider_ids: [] as string[],
    extensionEnabled: false,
  };
  if (bankBase.installed) {
    const getter = load(
      "@mantajs/bank-transfer/lib/capabilities",
    ).getBankCapabilities;
    if (typeof getter !== "function")
      throw new Error("Bank capability reader is unavailable");
    const bank = await getter(scope);
    if (
      ["registered", "enabled", "configured", "available"].some(
        (key) => typeof bank[key] !== "boolean",
      ) ||
      !Array.isArray(bank.provider_ids)
    )
      throw new Error("Invalid Bank capabilities");
    bankTransfer = {
      ...bankBase,
      ...bank,
      extensionEnabled: bankBase.enabled,
      canInitiate: bankBase.enabled && bank.available,
    };
  }
  // Documents is generic: report its actual module, without inventing a Core
  // checkout extension or treating package presence as an active registration.
  const documentsInstalled = scope.hasRegistration("manta_documents");
  if (documentsInstalled) scope.resolve("manta_documents");
  const documents = { installed: documentsInstalled, read: documentsInstalled, canInitiate: documentsInstalled };
  return { purchaseRules, companyCredit, bankTransfer, documents };
}

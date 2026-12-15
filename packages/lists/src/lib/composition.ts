import { MedusaError } from "@medusajs/framework/utils";

export type ListsComposition = Readonly<{
  enabled: true;
  personal_enabled: boolean;
  company_enabled: boolean;
  templates_enabled: boolean;
}>;
export type ListsOptions = Partial<Omit<ListsComposition, "enabled">>;

/** Module options are fixed for this installation, never a customer preference. */
export function listsComposition(options: unknown = {}): ListsComposition {
  if (!options || typeof options !== "object" || Array.isArray(options))
    throw new MedusaError(MedusaError.Types.INVALID_DATA, "Lists options must be an object");
  const keys = ["personal_enabled", "company_enabled", "templates_enabled"] as const;
  for (const [key, value] of Object.entries(options)) {
    if (!keys.includes(key as typeof keys[number]) || typeof value !== "boolean")
      throw new MedusaError(MedusaError.Types.INVALID_DATA, `Invalid Lists option: ${key}`);
  }
  return Object.freeze({ enabled: true, personal_enabled: true, company_enabled: true, templates_enabled: true, ...options });
}

/** Medusa injects database infrastructure and symbols into module service options. */
export function listsModuleComposition(options: unknown = {}): ListsComposition {
  if (!options || typeof options !== "object" || Array.isArray(options))
    return listsComposition(options);
  const businessOptions = Object.fromEntries(
    Object.entries(options).filter(([key]) => key !== "database"),
  );
  return listsComposition(businessOptions);
}

import type { MedusaContainer } from "@medusajs/framework/types";
import type ListsService from "../modules/lists/service";
import { MedusaError } from "@medusajs/framework/utils";
export const lists = (scope: MedusaContainer) =>
  scope.resolve<ListsService>("lists");
export const defaultSettings = {
  enabled: true,
  personal_enabled: true,
  company_enabled: true,
  templates_enabled: true,
};
export async function getSettings(scope: MedusaContainer) {
  const settings = lists(scope).compositionSettings;
  if (!settings)
    throw new MedusaError(MedusaError.Types.UNEXPECTED_STATE, "Lists module composition is unavailable");
  return { id: "lists_settings", ...settings };
}
export async function setSettings(
  scope: MedusaContainer,
  patch: Partial<typeof defaultSettings>,
) {
  void scope;
  void patch;
  throw new MedusaError(MedusaError.Types.CONFLICT, "configuration_managed_in_code: configure Lists in medusa-config.ts", "configuration_managed_in_code");
}

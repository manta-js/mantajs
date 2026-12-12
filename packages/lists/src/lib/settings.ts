import type { MedusaContainer } from "@medusajs/framework/types";
import type ListsService from "../modules/lists/service";
export const lists = (scope: MedusaContainer) =>
  scope.resolve<ListsService>("lists");
export const defaultSettings = {
  enabled: true,
  personal_enabled: true,
  company_enabled: true,
  templates_enabled: true,
};
export async function getSettings(scope: MedusaContainer) {
  const [row] = await lists(scope).listListsSettings({ id: "lists_settings" });
  return row ?? { id: "lists_settings", ...defaultSettings };
}
export async function setSettings(
  scope: MedusaContainer,
  patch: Partial<typeof defaultSettings>,
) {
  return lists(scope).upsertListsSettings({ id: "lists_settings", ...patch });
}

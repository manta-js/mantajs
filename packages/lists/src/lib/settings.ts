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
  const service=lists(scope);
  const id="lists_settings";
  const [existing]=await service.listListsSettings({id});
  if(existing)return service.updateListsSettings({id,...patch});
  try {return await service.createListsSettings({id,...patch});}
  catch(error) {
    // Native generated creates own their transaction; a concurrent initializer
    // can win the fixed primary key. Apply only this caller's changed columns.
    const duplicate=(value:unknown):boolean=>{
      if(!value||typeof value!=="object")return false;
      const row=value as {code?:unknown;cause?:unknown;originalError?:unknown};
      return row.code==="23505"||duplicate(row.cause)||duplicate(row.originalError);
    };
    if(!duplicate(error))throw error;
    return service.updateListsSettings({id,...patch});
  }
}

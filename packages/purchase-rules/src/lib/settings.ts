import type { MedusaContainer } from "@medusajs/framework/types";
import { rules } from "./runtime";
export async function purchaseRulesEnabled(
  container: MedusaContainer,
): Promise<boolean> {
  const [settings] = await rules(container).listPurchaseRulesSettings(
    { id: "default" },
    { take: 1 },
  );
  return settings?.enabled ?? true;
}
/** Called only by trusted Core Admin feature management after authorization. */
export async function setPurchaseRulesEnabled(
  enabled: boolean,
  container: MedusaContainer,
): Promise<void> {
  if (typeof enabled !== "boolean") throw new Error("enabled must be boolean");
  const svc = rules(container);
  const [row] = await svc.listPurchaseRulesSettings(
    { id: "default" },
    { take: 1 },
  );
  if (row) {
    await svc.updatePurchaseRulesSettings({ id: "default", enabled });
    return;
  }
  try {
    await svc.createPurchaseRulesSettings({ id: "default", enabled });
  } catch (error) {
    const [concurrent] = await svc.listPurchaseRulesSettings(
      { id: "default" },
      { take: 1 },
    );
    if (!concurrent) throw error;
    await svc.updatePurchaseRulesSettings({ id: "default", enabled });
  }
}

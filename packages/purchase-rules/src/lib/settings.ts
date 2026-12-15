import type { MedusaContainer } from "@medusajs/framework/types";
import { MedusaError } from "@medusajs/framework/utils";
import { rules } from "./runtime";

/** A registered module applies its rules; old rows are export data only. */
export async function purchaseRulesEnabled(container: MedusaContainer): Promise<boolean> {
  rules(container);
  return true;
}

/** Compatibility setter: it must never mutate an ignored legacy switch. */
export async function setPurchaseRulesEnabled(enabled: boolean, container: MedusaContainer): Promise<never> {
  void enabled;
  void container;
  throw new MedusaError(MedusaError.Types.CONFLICT, "configuration_managed_in_code: configure Purchase Rules in medusa-config.ts", "configuration_managed_in_code");
}

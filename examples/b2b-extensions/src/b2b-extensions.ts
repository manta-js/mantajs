import type { B2BExtension } from "@mantajs/core/extensions";
import { creditLimitExtension } from "./extensions/credit-limit";
import { customerTierExtension } from "./extensions/customer-tier";

/** Demo data; a real application reads its own module or ERP here. */
const LIMITS: Record<string, number> = { comp_demo: 5_000 };
const TIERS: Record<string, string> = { comp_demo: "gold" };

/** Pass to the plugin: `{ resolve: "@mantajs/core", options: { extensions: b2bExtensions } }`. */
export const b2bExtensions: readonly B2BExtension[] = [
  creditLimitExtension({ limitFor: (id) => LIMITS[id] ?? null }),
  customerTierExtension({ tierFor: (id) => TIERS[id] ?? null }),
];

import { AsyncLocalStorage } from "node:async_hooks";
import type { MedusaContainer } from "@medusajs/framework/types";
import { MedusaError } from "@medusajs/framework/utils";
import { getQuoteSettings } from "./quote-settings";
import { b2b } from "./context";
// Allow only the specific draft checked under Core’s B2B route and the adoption lease.
const currentDraft = new AsyncLocalStorage<string>();
export function withPrivateDraftConversion<T>(id:string, task:()=>Promise<T>){
  return currentDraft.run(id,task);
}
export async function assertPrivateDraftConversion(scope: MedusaContainer, draftId: string) {
  if (currentDraft.getStore() === draftId) return;
  if (!(await getQuoteSettings(scope)).merchant_initiated) return;
  const [binding] = await b2b(scope).listOrderContexts({ order_id: draftId }, { take: 1 });
  if (binding)
    throw new MedusaError(MedusaError.Types.FORBIDDEN,
      "Use the B2B Company draft conversion route",
      "company_draft_route_required");
}

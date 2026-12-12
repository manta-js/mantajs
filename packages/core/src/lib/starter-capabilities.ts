import { MedusaError } from "@medusajs/framework/utils";
import { readCommerceSettings, type CommerceMode } from "./commerce-settings";
import { getQuoteSettings } from "../negotiation/lib/quote-settings";
import type B2BCoreService from "../modules/b2b-core/service";
export type CapabilityScope = { resolve<T>(name: string): T; hasRegistration?(name: string): boolean }
type CapabilityReader = {
  addons?(scope: CapabilityScope): Promise<Record<string, unknown>>
  features(scope: CapabilityScope): { customer: boolean; merchant: boolean }
  settings(scope: CapabilityScope): Promise<{
    customer_initiated: boolean
    merchant_initiated: boolean
  }>
}

/** Installation and initiation are separate: disabling creation keeps history.
 * These installation-wide flags grant no actor or Company permission.
 * Runtime failures deliberately propagate; an outage is not plugin absence.
 */
export async function starterCapabilities(
  scope: CapabilityScope,
  mode: CommerceMode,
  reader: CapabilityReader
) {
  const features = reader.features(scope)
  const settings = await reader.settings(scope)
  if ([features.customer, features.merchant, settings.customer_initiated, settings.merchant_initiated]
    .some(value => typeof value !== "boolean"))
    throw new MedusaError(MedusaError.Types.UNEXPECTED_STATE, "Invalid runtime negotiation capabilities")
  const capability = (installed: boolean, initiate: boolean) => ({
    installed,
    read: installed,
    canInitiate: installed && initiate,
  })
  return {
    version: 1 as const,
    mode,
    core: true as const,
    quotation: capability(features.customer, settings.customer_initiated),
    salesProposals: capability(features.merchant, settings.merchant_initiated),
    ...(reader.addons ? await reader.addons(scope) : {}),
  }
}

/** Public installation-wide bootstrap. No identity, Company or authorization data. */
export async function readStarterCapabilities(scope: CapabilityScope) {
  const { mode } = await readCommerceSettings(scope.resolve<B2BCoreService>("b2b_core"));
  return starterCapabilities(scope, mode, {
    features: readerScope => {
      const engine = readerScope.resolve<{ negotiationFeatures: Set<string> }>("b2b_proposition_management");
      if (!(engine.negotiationFeatures instanceof Set)) throw new MedusaError(MedusaError.Types.UNEXPECTED_STATE, "The Core negotiation registry is unavailable");
      return { customer: engine.negotiationFeatures.has("quotation"), merchant: engine.negotiationFeatures.has("sales-proposals") };
    },
    settings: getQuoteSettings,
  });
}

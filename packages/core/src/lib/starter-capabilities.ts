import type { MedusaContainer } from "@medusajs/framework/types";
import type { B2BExtension } from "../extensions/types";
import { MedusaError } from "@medusajs/framework/utils";
import { readCommerceSettings, type CommerceMode } from "./commerce-settings";
import { getQuoteSettings } from "../negotiation/lib/quote-settings";
import type B2BCoreService from "../modules/b2b-core/service";
export type CapabilityScope = { resolve<T>(name: string): T; hasRegistration?(name: string): boolean }
export type ExtensionCapability = {installed:true;read:true;canInitiate:boolean;enabled:boolean};
type CapabilityReader = {
  extensions?(scope: CapabilityScope): Promise<Record<string, ExtensionCapability>>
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
    ...(reader.extensions ? {extensions:await reader.extensions(scope)} : {}),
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
    extensions: readExtensionCapabilities,
  });
}

/** Generic installation metadata. Optional plugins own their state and enforce access
 * independently; no Company identity, quota, or actor permission is published here. */
export async function readExtensionCapabilities(scope:CapabilityScope):Promise<Record<string,ExtensionCapability>> {
  const {extensions}=scope.resolve<{extensions:{list():readonly B2BExtension[]}}>("b2b_core");
  if(!extensions || typeof extensions.list!=="function")throw new MedusaError(MedusaError.Types.UNEXPECTED_STATE,"The Core extension registry is unavailable");
  const result:Record<string,ExtensionCapability>={};
  for(const extension of extensions.list()){
    const feature=extension.feature;if(!feature)continue;
    const enabled=feature.isEnabled?await feature.isEnabled({container:scope as MedusaContainer}):true;
    if(typeof enabled!=="boolean")throw new MedusaError(MedusaError.Types.UNEXPECTED_STATE,"Invalid extension capability");
    result[feature.key]={installed:true,read:true,canInitiate:enabled,enabled};
  }
  return result;
}

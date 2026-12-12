export type CompanyTarget = { id: string; name: string }
export type CompanyAudience = { company_ids: string[]; company_group_ids: string[]; commerce_types?: string[]; companies: CompanyTarget[]; company_groups: CompanyTarget[] }
type Fetch = <T>(path: string) => Promise<T>

/** The offer-authorized DTO includes assigned names; no directory permission or
 * per-target request is needed to edit native dates/conditions. */
export async function loadOfferAudience(fetch: Fetch, path: string, unavailable = "Unavailable target") {
  const audience = await fetch<CompanyAudience>(path)
  const targets = (ids: string[], rows: CompanyTarget[]) => {
    const names = new Map((rows ?? []).map(row => [row.id, row.name]))
    return ids.map(id => ({ id, name: names.get(id) || unavailable }))
  }
  const companies = targets(audience.company_ids, audience.companies)
  const groups = targets(audience.company_group_ids, audience.company_groups)
  return { companies, groups, commerce: audience.commerce_types?.length === 1 ? audience.commerce_types[0] : "both" }
}

export function offerAudienceSelection(companies: CompanyTarget[], groups: CompanyTarget[]) {
  return { company_ids: companies.map(row => row.id), company_group_ids: groups.map(row => row.id) }
}

export const MAX_OFFER_TARGETS = 100
export function withinOfferTargetLimit(companies: CompanyTarget[], groups: CompanyTarget[]) {
  return companies.length <= MAX_OFFER_TARGETS && groups.length <= MAX_OFFER_TARGETS
}

/** Keep updated names when a later search no longer includes a selected ID. */
export function refreshOfferTargets(selected: CompanyTarget[], fresh: { value: string; label: string }[]) {
  const names = new Map(fresh.map(option => [option.value, option.label]))
  if (!selected.some(target => names.has(target.id) && names.get(target.id) !== target.name)) return selected
  return selected.map(target => names.has(target.id) ? { ...target, name: names.get(target.id)! } : target)
}

/** Fixed exclusions are part of the server query and cache key. Neither paging
 * nor searching can accidentally restore a Company already covered by a group. */
export function offerCompanyOptionQuery(params: { q?: string; limit?: number; offset?: number }, groupIds: string[], selectedCompanyIds: string[]) {
  return { ...params,
    exclude_company_group_ids: JSON.stringify([...new Set(groupIds)].sort()),
    exclude_company_ids: JSON.stringify([...new Set(selectedCompanyIds)].sort()),
  }
}

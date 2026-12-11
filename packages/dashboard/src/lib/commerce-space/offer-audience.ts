export type CompanyTarget = { id: string; name: string }
export type CompanyAudience = { company_ids: string[]; company_group_ids: string[]; commerce_types?: string[] }
type Fetch = <T>(path: string) => Promise<T>

/** Load the persisted selection, including targets outside the first search page.
 * Only a deleted target gets a placeholder; permission/service failures block save.
 */
export async function loadOfferAudience(fetch: Fetch, path: string) {
  const audience = await fetch<CompanyAudience>(path)
  const load = (collection: "companies" | "company-groups", ids: string[]) => Promise.all(ids.map(async id => {
    try {
      const result = await fetch<Record<string, CompanyTarget>>(`/admin/b2b/${collection}/${encodeURIComponent(id)}`)
      return result[collection === "companies" ? "company" : "company_group"]
    } catch (error) {
      if ((error as { status?: number }).status !== 404) throw error
      return { id, name: collection === "companies" ? "Deleted company" : "Deleted company group" }
    }
  }))
  const [companies, groups] = await Promise.all([load("companies", audience.company_ids), load("company-groups", audience.company_group_ids)])
  return { companies, groups, commerce: audience.commerce_types?.length === 1 ? audience.commerce_types[0] : "both" }
}

export function offerAudienceSelection(companies: CompanyTarget[], groups: CompanyTarget[]) {
  return { company_ids: companies.map(row => row.id), company_group_ids: groups.map(row => row.id) }
}

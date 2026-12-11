import { useEffect, useState } from "react"
import { useQuery } from "@tanstack/react-query"
import { queryClient } from "../lib/query-client"
import { Label, Heading, Text, Button, Select } from "@medusajs/ui"
import { useComboboxData } from "./use-combobox-data"
import { Combobox } from "../components/inputs/combobox"
import { useCommerceSpace } from "../providers/commerce-space-provider"

import { loadOfferAudience, offerAudienceSelection, type CompanyTarget as Target } from "../lib/commerce-space/offer-audience"
function TargetPicker({ collection, label, value, onChange }: {
  collection: "companies" | "company_groups"; label: string;
  value: Target[]; onChange: (value: Target[]) => void
}) {
  const { sdk, scope } = useCommerceSpace()
  const path = `/admin/b2b/${collection.replace("_", "-")}`
  const data = useComboboxData({
    queryKey: scope(["company-target-options", collection]),
    queryFn: (params) => sdk.client.fetch<Record<string, any> & { count: number; offset: number; limit: number }>(path, { query: params }),
    getOptions: (data) => (data[collection] as Target[]).map((row) => ({ value: row.id, label: row.name })),
  })
  const options = [...new Map([...data.options, ...value.map((row) => ({ value: row.id, label: row.name }))].map((row) => [row.value, row])).values()]
  return <div className="flex flex-col gap-y-2">
    <Label>{label}</Label>
    <Combobox {...data} disabled={false} aria-label={label} options={data.options}
      selectedOptions={value.map((row) => ({ value: row.id, label: row.name }))}
      value={value.map((row) => row.id)} displayMode="chips" placeholder={`Select ${label.toLowerCase()}`}
      onChange={(ids) => onChange((ids || []).map((id) => ({ id, name: options.find((row) => row.value === id)?.label || id })))}
      noResultsPlaceholder={data.isPending ? "Loading…" : `No ${label.toLowerCase()} found.`} />
    {data.isError && <div><Text size="small" className="text-ui-fg-error" role="alert">{data.error.message}</Text><Button type="button" size="small" variant="secondary" onClick={() => data.refetch()}>Retry</Button></div>}
  </div>
}

type Offer = { kind: "price-lists" | "promotions"; id: string }
export function useOfferTargeting(offer?: Offer) {
  const { space, sdk, scope } = useCommerceSpace()
  const [companies, setCompanies] = useState<Target[]>([])
  const [groups, setGroups] = useState<Target[]>([])
  const [commerce, setCommerce] = useState("both")
  const [hydratedPath, setHydratedPath] = useState<string>()
  const path = offer ? `/admin/b2b/${offer.kind}/${encodeURIComponent(offer.id)}/audience` : undefined
  const queryKey = scope(["company-audience", offer?.kind, offer?.id])
  const resource = useQuery({
    queryKey,
    enabled: space === "b2b" && !!path,
    queryFn: () => loadOfferAudience(<T,>(path: string) => sdk.client.fetch<T>(path), path!),
  })
  useEffect(() => {
    if (resource.data) {
      setCompanies(resource.data.companies)
      setGroups(resource.data.groups)
      setCommerce(resource.data.commerce)
      setHydratedPath(path)
    }
  }, [resource.data, path])
  const editing = space === "b2b" && !!offer
  const loading = editing && (resource.isPending || (!resource.isError && hydratedPath !== path))
  const error = editing && resource.isError ? resource.error : null
  const selection = offerAudienceSelection(companies, groups)
  const dirty = commerce !== (resource.data?.commerce ?? "both") || JSON.stringify(selection) !== JSON.stringify({ company_ids: resource.data?.companies.map(row => row.id) ?? [], company_group_ids: resource.data?.groups.map(row => row.id) ?? [] })
  return {
    loading, error, dirty,
    summary: space === "b2b" ? <Text size="small" className="text-ui-fg-subtle">{loading ? "Loading company availability…" : error ? error.message : `${companies.length || groups.length ? `${companies.length} companies · ${groups.length} company groups` : "No company restriction"} · ${commerce === "b2b" ? "Business purchases only" : commerce === "b2c" ? "Personal purchases only" : "Personal and business purchases"}`}</Text> : null,
    save: async () => {
      if (!editing) return
      if (loading || error) throw new Error("Load company availability before saving")
      await sdk.client.fetch(path!, { method: "POST", body: { ...selection, commerce_types: commerce === "both" ? ["b2c", "b2b"] : [commerce] } })
      await queryClient.invalidateQueries({ queryKey })
      const leavesBusinessSpace = commerce === "b2c" && !companies.length && !groups.length
      await queryClient.invalidateQueries({ queryKey: [offer.kind], refetchType: leavesBusinessSpace ? "inactive" : "active" })
      return leavesBusinessSpace ? `/b2b/${offer.kind}` : undefined
    },
    fields: space === "b2b" ? loading ? <Text size="small" role="status">Loading company availability…</Text> : error ? <div role="alert"><Text size="small">{error.message}</Text><Button type="button" size="small" variant="secondary" onClick={() => resource.refetch()}>Retry</Button></div> : <div className="flex flex-col gap-y-4">
      <Heading level="h2">Company availability</Heading>
      <Text size="small" className="text-ui-fg-subtle">Companies and company groups combine with the other promotion or price list conditions.</Text>
      {editing && <div className="flex flex-col gap-y-2"><Label>Purchase context</Label><Select value={commerce} onValueChange={setCommerce}><Select.Trigger><Select.Value /></Select.Trigger><Select.Content><Select.Item value="both">Personal and business purchases</Select.Item><Select.Item value="b2c">Personal purchases only</Select.Item><Select.Item value="b2b">Business purchases only</Select.Item></Select.Content></Select></div>}
      <TargetPicker collection="companies" label="Companies" value={companies} onChange={setCompanies} />
      <TargetPicker collection="company_groups" label="Company groups" value={groups} onChange={setGroups} />
    </div> : null,
    payload: space === "b2b" ? { additional_data: { b2b_audience: {
      ...selection,
    } } } : {},
  }
}

/** Company context occupies the native availability/conditions section. */
export function OfferTargetingSummary(offer: Offer) {
  return useOfferTargeting(offer).summary
}

import { useEffect, useState } from "react"
import { useQuery } from "@tanstack/react-query"
import { queryClient } from "../lib/query-client"
import { Label, Heading, Text, Button, Select } from "@medusajs/ui"
import { useComboboxData } from "./use-combobox-data"
import { Combobox } from "../components/inputs/combobox"
import { useTranslation } from "react-i18next"
import { usePermissions } from "../providers/permissions-provider"
import { useCommerceSpace } from "../providers/commerce-space-provider"

import { loadOfferAudience, offerAudienceSelection, offerCompanyOptionQuery, MAX_OFFER_TARGETS, withinOfferTargetLimit, refreshOfferTargets, type CompanyTarget as Target } from "../lib/commerce-space/offer-audience"
const noGroupExclusions: string[] = []
export function TargetPicker({ collection, label, value, onChange, readOnly, excludedGroupIds = noGroupExclusions }: {
  collection: "companies" | "company_groups"; label: string;
  value: Target[]; onChange: (value: Target[]) => void; readOnly: boolean; excludedGroupIds?: string[]
}) {
  const { sdk, scope } = useCommerceSpace()
  const { t } = useTranslation()
  const isCompanies = collection === "companies"
  const overLimit = value.length > MAX_OFFER_TARGETS
  const exclusions = offerCompanyOptionQuery({}, excludedGroupIds, value.map(row => row.id))
  const path = isCompanies ? "/admin/b2b/offer-company-options" : "/admin/b2b/company-groups"
  const data = useComboboxData({
    queryKey: scope(["company-target-options", collection, ...(isCompanies ? [exclusions] : [])]),
    enabled: !readOnly && !overLimit,
    keepPreviousOptions: !isCompanies,
    queryFn: (params) => sdk.client.fetch<Record<string, any> & { count: number; offset: number; limit: number }>(path, { query: isCompanies ? offerCompanyOptionQuery(params, excludedGroupIds, value.map(row => row.id)) : params }),
    getOptions: (data) => (data[collection] as Target[]).map((row) => ({ value: row.id, label: row.name })),
  })
  const options = [...new Map([...value.map((row) => ({ value: row.id, label: row.name })), ...data.options].map((row) => [row.value, row])).values()]
  useEffect(() => {
    const refreshed = refreshOfferTargets(value, data.options)
    if (refreshed !== value) onChange(refreshed)
  }, [value, data.options, onChange])
  const denied = (data.error as { status?: number } | null)?.status === 403
  return <div className="flex flex-col gap-y-2">
    <Label>{label}</Label>
    <Combobox disabled={readOnly || data.isError || (data.isPending && !overLimit)} aria-label={label}
      searchValue={data.searchValue} onSearchValueChange={data.onSearchValueChange}
      fetchNextPage={data.hasNextPage && !data.isFetchingNextPage ? () => { void data.fetchNextPage() } : undefined}
      isFetchingNextPage={data.isFetchingNextPage}
      options={data.options.filter(option => !value.some(row => row.id === option.value)).map(option => ({ ...option, disabled: value.length >= MAX_OFFER_TARGETS }))}
      selectedOptions={value.map((row) => ({ value: row.id, label: options.find(option => option.value === row.id)?.label || row.name }))}
      value={value.map((row) => row.id)} displayMode="chips" placeholder={t("b2b.offers.select", { label })}
      onChange={(ids) => {
        const next = ids || []
        if (next.length > MAX_OFFER_TARGETS && next.length >= value.length) return
        onChange(next.map((id) => ({ id, name: options.find((row) => row.value === id)?.label || id })))
      }}
      noResultsPlaceholder={overLimit ? t("b2b.offers.tooMany", { limit: MAX_OFFER_TARGETS }) : data.isPending ? t("b2b.offers.loading") : t("b2b.offers.noResults")} />
    <Text size="small" className="text-ui-fg-subtle">{t("b2b.offers.limit", { count: value.length, limit: MAX_OFFER_TARGETS })}</Text>
    {(readOnly || denied) && <Text size="small" className="text-ui-fg-subtle">{t("b2b.offers.readOnly")}</Text>}
    {!readOnly && data.isError && !denied && <div><Text size="small" className="text-ui-fg-error" role="alert">{data.error.message}</Text><Button type="button" size="small" variant="secondary" onClick={() => data.refetch()}>{t("b2b.offers.retry")}</Button></div>}
  </div>
}

/** Legacy Company-scoped offers can still carry a personal-only rule. Display
 * it faithfully; only an explicit merchant choice changes that persisted value. */
export function OfferPurchaseContext({ commerce, onChange }: { commerce: string; onChange: (value: string) => void }) {
  const { t } = useTranslation()
  return <div className="flex flex-col gap-y-2">
    <Label>{t("b2b.offers.context")}</Label>
    <Select value={commerce} onValueChange={onChange}>
      <Select.Trigger><Select.Value>{commerce === "b2c" ? t("b2b.offers.personal") : undefined}</Select.Value></Select.Trigger>
      <Select.Content>
        {commerce === "b2c" && <Select.Item value="b2c" disabled>{t("b2b.offers.personal")}</Select.Item>}
        <Select.Item value="both">{t("b2b.offers.both")}</Select.Item>
        <Select.Item value="b2b">{t("b2b.offers.business")}</Select.Item>
      </Select.Content>
    </Select>
    {commerce === "b2c" && <Text size="small" className="text-ui-fg-subtle">{t("b2b.offers.legacyPersonalHint")}</Text>}
  </div>
}

type Offer = { kind: "price-lists" | "promotions"; id: string }
export function useOfferTargeting(offer?: Offer) {
  const { space, sdk, scope } = useCommerceSpace()
  const { t } = useTranslation()
  const { can, isLoading: permissionsLoading } = usePermissions()
  const canReadCompanies = !permissionsLoading && can("b2b_company" as Parameters<typeof can>[0], "read")
  const canReadGroups = !permissionsLoading && can("b2b_company_group" as Parameters<typeof can>[0], "read")
  const [companies, setCompanies] = useState<Target[]>([])
  const [groups, setGroups] = useState<Target[]>([])
  const [commerce, setCommerce] = useState("b2b")
  const [baseline, setBaseline] = useState<{ companies: Target[]; groups: Target[]; commerce: string }>()
  const [hydratedPath, setHydratedPath] = useState<string>()
  const path = offer ? `/admin/b2b/${offer.kind}/${encodeURIComponent(offer.id)}/audience` : undefined
  const queryKey = scope(["company-audience", offer?.kind, offer?.id])
  const resource = useQuery({
    queryKey,
    enabled: space === "b2b" && !!path,
    queryFn: () => loadOfferAudience(<T,>(path: string) => sdk.client.fetch<T>(path), path!, t("b2b.offers.unavailable")),
  })
  useEffect(() => {
    if (resource.data && hydratedPath !== path) {
      setBaseline(resource.data)
      setCompanies(resource.data.companies)
      setGroups(resource.data.groups)
      setCommerce(resource.data.commerce)
      setHydratedPath(path)
    }
  }, [resource.data, path, hydratedPath])
  const editing = space === "b2b" && !!offer
  const loading = editing && (resource.isPending || (!resource.isError && hydratedPath !== path))
  const loadError = editing && resource.isError && hydratedPath !== path ? resource.error : null
  const selection = offerAudienceSelection(companies, groups)
  const dirty = commerce !== (baseline?.commerce ?? "b2b") || JSON.stringify(selection) !== JSON.stringify({ company_ids: baseline?.companies.map(row => row.id) ?? [], company_group_ids: baseline?.groups.map(row => row.id) ?? [] })
  const error = space === "b2b" ? loadError || (dirty && !withinOfferTargetLimit(companies, groups) ? new Error(t("b2b.offers.tooMany", { limit: MAX_OFFER_TARGETS })) : null) : null
  return {
    loading, error, dirty,
    summary: space === "b2b" ? <Text size="small" className="text-ui-fg-subtle">{loading ? t("b2b.offers.loading") : error ? error.message : `${companies.length || groups.length ? `${t("b2b.offers.companyCount", { count: companies.length })} · ${t("b2b.offers.groupCount", { count: groups.length })}` : t("b2b.offers.unrestricted")} · ${t(commerce === "b2b" ? "b2b.offers.business" : commerce === "b2c" ? "b2b.offers.personal" : "b2b.offers.both")}`}</Text> : null,
    preflight: async () => {
      if (space !== "b2b") return
      if (loading || error) throw new Error(error?.message || t("b2b.offers.loading"))
      if (editing && dirty) await sdk.client.fetch(`${path}/validate`, { method: "POST", body: { ...selection, commerce_types: commerce === "both" ? ["b2c", "b2b"] : [commerce] } })
    },
    save: async (): Promise<string | undefined> => {
      if (!editing || !dirty) return undefined
      if (loading || error) throw new Error(error?.message || t("b2b.offers.loading"))
      await sdk.client.fetch(path!, { method: "POST", body: { ...selection, commerce_types: commerce === "both" ? ["b2c", "b2b"] : [commerce] } })
      setBaseline({ companies, groups, commerce })
      await queryClient.invalidateQueries({ queryKey })
      await queryClient.invalidateQueries({ queryKey: [offer.kind] })
      return undefined
    },
    fields: space === "b2b" ? loading ? <Text size="small" role="status">{t("b2b.offers.loading")}</Text> : loadError ? <div role="alert"><Text size="small">{loadError.message}</Text><Button type="button" size="small" variant="secondary" onClick={() => resource.refetch()}>{t("b2b.offers.retry")}</Button></div> : <div className="flex flex-col gap-y-4">
      <Heading level="h2">{t("b2b.offers.title")}</Heading>
      <Text size="small" className="text-ui-fg-subtle">{t("b2b.offers.hint")}</Text>
      {editing && <OfferPurchaseContext commerce={commerce} onChange={setCommerce} />}
      <TargetPicker collection="companies" label={t("b2b.offers.companies")} value={companies} onChange={setCompanies} readOnly={!canReadCompanies || (!!groups.length && !canReadGroups) || groups.length > MAX_OFFER_TARGETS} excludedGroupIds={groups.map(group => group.id)} />
      <TargetPicker collection="company_groups" label={t("b2b.offers.groups")} value={groups} onChange={setGroups} readOnly={!canReadGroups} />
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

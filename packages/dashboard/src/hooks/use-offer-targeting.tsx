import { useState } from "react"
import { Label, Heading, Text, Button } from "@medusajs/ui"
import { useComboboxData } from "./use-combobox-data"
import { Combobox } from "../components/inputs/combobox"
import { useCommerceSpace } from "../providers/commerce-space-provider"

type Target = { id: string; name: string }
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

export function useOfferTargeting() {
  const { space } = useCommerceSpace()
  const [companies, setCompanies] = useState<Target[]>([])
  const [groups, setGroups] = useState<Target[]>([])
  return {
    fields: space === "b2b" ? <div className="flex flex-col gap-y-4">
      <Heading level="h2">Company availability</Heading>
      <Text size="small" className="text-ui-fg-subtle">Companies and company groups combine with the other promotion or price list conditions.</Text>
      <TargetPicker collection="companies" label="Companies" value={companies} onChange={setCompanies} />
      <TargetPicker collection="company_groups" label="Company groups" value={groups} onChange={setGroups} />
    </div> : null,
    payload: space === "b2b" ? { additional_data: { b2b_audience: {
      company_ids: companies.map((row) => row.id), company_group_ids: groups.map((row) => row.id),
    } } } : {},
  }
}

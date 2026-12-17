import React, { useState } from "react"
import { Button, Input, Text } from "@medusajs/ui"
import { useTranslation } from "react-i18next"
import type { CompanyTarget } from "../lib/commerce-space/offer-audience"

const previewSize = 5

function TargetList({ rows, group = false }: { rows: CompanyTarget[]; group?: boolean }) {
  const { t } = useTranslation()
  const [expanded, setExpanded] = useState(false)
  const [query, setQuery] = useState("")
  if (!rows.length) return null

  const searchable = !group && rows.length > previewSize
  const label = group ? t("b2b.offers.groupCount", { count: rows.length })
    : t("b2b.offers.companyCount", { count: rows.length })
  const filter = query.trim().toLocaleLowerCase()
  const visible = !searchable ? rows : expanded
    ? rows.filter(row => row.name.toLocaleLowerCase().includes(filter))
    : rows.slice(0, previewSize)

  return (
    <section aria-label={label} className="flex min-w-0 flex-col gap-1">
      <div className="flex flex-wrap items-center gap-2">
        <Text size="small" weight="plus">{label}</Text>
        {searchable && (
          <Button type="button" size="small" variant="transparent" aria-expanded={expanded}
            onClick={() => { setExpanded(!expanded); setQuery("") }}>
            {expanded ? t("actions.close") : t("actions.showMore")}
          </Button>
        )}
      </div>
      {searchable && expanded && (
        <Input type="search" aria-label={t("b2b.offers.companies")}
          placeholder={t("general.search")} value={query} onChange={e => setQuery(e.target.value)} />
      )}
      <ul className="flex max-h-48 flex-col gap-1 overflow-y-auto">
        {visible.map(row => <li className="text-ui-fg-base txt-small" style={{ overflowWrap: "anywhere" }} key={row.id}>{row.name}</li>)}
      </ul>
      {!visible.length && <Text size="small" role="status">{t("b2b.offers.noResults")}</Text>}
    </section>
  )
}

export function OfferAudienceSummary({ companies, groups, commerce }: {
  companies: CompanyTarget[]; groups: CompanyTarget[]; commerce: string
}) {
  const { t } = useTranslation()
  return (
    <div className="flex min-w-0 flex-col gap-2 text-ui-fg-subtle">
      <Text size="small">
        {t(commerce === "b2b" ? "b2b.offers.business" : commerce === "b2c" ? "b2b.offers.personal" : "b2b.offers.both")}
      </Text>
      {!companies.length && !groups.length && <Text size="small">{t("b2b.offers.unrestricted")}</Text>}
      <TargetList rows={groups} group />
      <TargetList rows={companies} />
    </div>
  )
}

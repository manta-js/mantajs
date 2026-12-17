import React, { useState } from "react"
import { Button, Input, Text } from "@medusajs/ui"
import { useTranslation } from "react-i18next"
import type { CompanyTarget } from "../lib/commerce-space/offer-audience"

const previewSize = 5
const rowClass = "grid items-start gap-x-3 gap-y-1 text-ui-fg-base"
const columns = { gridTemplateColumns: "minmax(0, 2fr) minmax(0, 3fr)" }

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
    <section aria-label={label} className={rowClass} style={columns}>
      <Text size="small" className="text-ui-fg-subtle">{group ? t("b2b.offers.groups") : t("b2b.offers.companies")}</Text>
      <div className="flex min-w-0 flex-col items-start gap-2">
        {searchable && expanded && (
          <Input type="search" aria-label={t("b2b.offers.companies")}
            placeholder={t("general.search")} value={query} onChange={e => setQuery(e.target.value)} />
        )}
        <ul className="flex max-h-48 w-full flex-col gap-1 overflow-y-auto">
          {visible.map(row => <li className="txt-small-plus" style={{ overflowWrap: "anywhere" }} key={row.id}>{row.name}</li>)}
        </ul>
        {!visible.length && <Text size="small" role="status">{t("b2b.offers.noResults")}</Text>}
        {searchable && (
          <Button type="button" size="small" variant="secondary" aria-expanded={expanded}
            onClick={() => { setExpanded(!expanded); setQuery("") }}>
            {expanded ? t("actions.close") : t("actions.showMore") + " (" + (rows.length - previewSize) + ")"}
          </Button>
        )}
      </div>
    </section>
  )
}

export function OfferAudienceSummary({ companies, groups, commerce }: {
  companies: CompanyTarget[]; groups: CompanyTarget[]; commerce: string
}) {
  const { t } = useTranslation()
  return (
    <div className="flex min-w-0 flex-col gap-y-3">
      <div className={rowClass} style={columns}>
        <Text size="small" className="text-ui-fg-subtle">{t("b2b.offers.context")}</Text>
        <Text size="small" weight="plus">
          {t(commerce === "b2b" ? "b2b.offers.business" : commerce === "b2c" ? "b2b.offers.personal" : "b2b.offers.both")}
        </Text>
      </div>
      {!companies.length && !groups.length && commerce !== "b2c" && (
        <div className={rowClass} style={columns}>
          <Text size="small" className="text-ui-fg-subtle">{t("b2b.offers.companies")}</Text>
          <Text size="small" weight="plus">{t("b2b.offers.unrestricted")}</Text>
        </div>
      )}
      <TargetList rows={groups} group />
      <TargetList rows={companies} />
    </div>
  )
}

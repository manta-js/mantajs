import { HttpTypes } from "@medusajs/types"
import { Container, Heading, StatusBadge, Text } from "@medusajs/ui"
import { useTranslation } from "react-i18next"
import { Link } from "react-router-dom"

import { B2B_PATH } from "../../../lib/commerce-space/space"

/** A Company of a buyer, as the B2B buyer routes add it to the customer. */
export type BuyerCompany = {
  buyer_id: string
  company_id: string
  name: string
  status: string
  active: boolean
}

export const buyerCompaniesOf = (
  customer: HttpTypes.AdminCustomer
): BuyerCompany[] =>
  (customer as { b2b_companies?: BuyerCompany[] }).b2b_companies ?? []

const companyPath = (company: BuyerCompany) =>
  `${B2B_PATH}/${company.company_id}`

/** The Companies of a buyer in a list cell. */
export const BuyerCompaniesCell = ({
  customer,
}: {
  customer: HttpTypes.AdminCustomer
}) => {
  const companies = buyerCompaniesOf(customer)

  if (!companies.length) {
    return <span className="text-ui-fg-muted">-</span>
  }

  return (
    <span className="truncate">
      {companies.map((company) => company.name).join(", ")}
    </span>
  )
}

/** The Companies of a buyer on the buyer page, in place of the groups. */
export const BuyerCompaniesSection = ({
  customer,
}: {
  customer: HttpTypes.AdminCustomer
}) => {
  const { t } = useTranslation()
  const companies = buyerCompaniesOf(customer)

  return (
    <Container className="divide-y p-0">
      <div className="px-6 py-4">
        <Heading level="h2">{t("b2b.buyers.companies")}</Heading>
      </div>
      {companies.length ? (
        companies.map((company) => (
          <div
            key={company.buyer_id}
            className="flex items-center justify-between px-6 py-4"
          >
            <Link
              to={companyPath(company)}
              className="txt-compact-small-plus text-ui-fg-interactive hover:text-ui-fg-interactive-hover"
            >
              {company.name}
            </Link>
            {!company.active && (
              <StatusBadge color="grey">{t("b2b.buyers.inactive")}</StatusBadge>
            )}
          </div>
        ))
      ) : (
        <Text size="small" className="px-6 py-4 text-ui-fg-subtle">
          {t("b2b.buyers.noCompany")}
        </Text>
      )}
    </Container>
  )
}

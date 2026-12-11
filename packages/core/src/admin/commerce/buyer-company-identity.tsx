import { usePermissions } from "@medusajs/dashboard/hooks";
import { useTranslation } from "react-i18next";
import { Container, Heading, StatusBadge, Table, Text, Tooltip } from "@medusajs/ui";
import { CompanyInvitationStatus, CompanyInvitationDelivery, CompanyBuyerAccess } from "../components/company-buyer-access";
import { Link } from "react-router-dom";

type Company = { buyer_id: string | null; invitation_id?: string; invitation_status?: string | null; delivery_status?: string | null; company_id: string; name: string; available?: boolean; status: string; active: boolean };
type Buyer = { id: string; b2b_companies?: Company[] };
const companyPath = (company: Company) => `/b2b/companies/${encodeURIComponent(company.company_id)}`;

const companyName = (company: Company, unavailable: string) => company.available === false || !company.name?.trim()
  ? unavailable : company.name;

/** A directory row stays compact and describes active memberships only. */
export function BuyerCompaniesCell({ customer }: { customer: Buyer }) {
  const { t } = useTranslation();
  const companies = customer.b2b_companies ?? [];
  if (!companies.length) return <span className="text-ui-fg-muted">—</span>;
  const suspendedCount = companies.filter(company => company.available !== false && company.status === "suspended").length;
  return <div className="flex items-center gap-x-2">
    <span className="truncate">{companyName(companies[0], t("b2b.buyers.companyUnavailable"))}</span>
    {companies.length > 1 && <Text size="small" className="shrink-0 text-ui-fg-subtle">+{companies.length - 1}</Text>}
    {suspendedCount > 0 && <Tooltip content={t("b2b.buyers.suspendedCompanyHint", { count: suspendedCount })}>
      <span className="shrink-0" aria-label={t("b2b.buyers.suspendedCompanyHint", { count: suspendedCount })}>
        <StatusBadge color="orange">{t("b2b.buyers.suspendedCompanyCount", { count: suspendedCount })}</StatusBadge>
      </span>
    </Tooltip>}
  </div>;
}

/** Membership history is separate from the native Customer account status. */
export function BuyerCompaniesSection({ customer }: { customer: Buyer }) {
  const { hasPermission } = usePermissions();
  const canReadCompanies = hasPermission("b2b_company:read");
  const { t } = useTranslation();
  const companies = customer.b2b_companies ?? [];
  return <Container className="divide-y p-0">
    <div className="px-6 py-4"><Heading level="h2">{t("b2b.buyers.companiesTitle")}</Heading></div>
    {companies.length ? <div className="overflow-x-auto"><Table>
      <Table.Header><Table.Row><Table.HeaderCell>{t("b2b.buyers.companies")}</Table.HeaderCell><Table.HeaderCell>{t("b2b.buyers.companyStatus")}</Table.HeaderCell><Table.HeaderCell>{t("b2b.buyers.membership")}</Table.HeaderCell><Table.HeaderCell>{t("b2b.buyers.invitation")}</Table.HeaderCell><Table.HeaderCell>{t("b2b.buyers.delivery")}</Table.HeaderCell></Table.Row></Table.Header>
      <Table.Body>{companies.map(company => <Table.Row key={company.company_id}>
        <Table.Cell>{canReadCompanies && company.available !== false ? <Link className="font-medium hover:underline" to={companyPath(company)}>{companyName(company, t("b2b.buyers.companyUnavailable"))}</Link> : companyName(company, t("b2b.buyers.companyUnavailable"))}</Table.Cell>
        <Table.Cell><StatusBadge color={company.available === false ? "grey" : company.status === "suspended" ? "orange" : "green"}>{t(company.available === false ? "b2b.buyers.companyUnavailable" : company.status === "suspended" ? "b2b.buyers.companySuspended" : "b2b.buyers.companyActive")}</StatusBadge></Table.Cell>
        <Table.Cell><CompanyBuyerAccess active={company.active} hasMembership={!!company.buyer_id} /></Table.Cell>
        <Table.Cell><CompanyInvitationStatus status={company.invitation_status} /></Table.Cell>
        <Table.Cell><CompanyInvitationDelivery status={company.delivery_status} /></Table.Cell>
      </Table.Row>)}</Table.Body>
    </Table></div> : <Text size="small" className="px-6 py-4 text-ui-fg-subtle">{t("b2b.buyers.noMemberships")}</Text>}
  </Container>;
}

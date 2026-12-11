import { Container, Heading, StatusBadge, Table, Text } from "@medusajs/ui";
import { Link } from "react-router-dom";

type Company = { buyer_id: string; company_id: string; name: string; status: string; active: boolean };
type Buyer = { id: string; b2b_companies?: Company[] };
const companyPath = (company: Company) => `/b2b/companies/${encodeURIComponent(company.company_id)}`;

/** A directory row stays compact and describes active memberships only. */
export function BuyerCompaniesCell({ customer }: { customer: Buyer }) {
  const companies = (customer.b2b_companies ?? []).filter(company => company.active);
  if (!companies.length) return <span className="text-ui-fg-muted">—</span>;
  return <div className="flex items-center gap-x-2">
    <Link className="truncate hover:underline" to={companyPath(companies[0])}>{companies[0].name}</Link>
    {companies.length > 1 && <Text size="small" className="shrink-0 text-ui-fg-subtle">+{companies.length - 1}</Text>}
  </div>;
}

/** Membership history is separate from the native Customer account status. */
export function BuyerCompaniesSection({ customer }: { customer: Buyer }) {
  const companies = customer.b2b_companies ?? [];
  return <Container className="divide-y p-0">
    <div className="px-6 py-4"><Heading level="h2">Companies</Heading></div>
    {companies.length ? <div className="overflow-x-auto"><Table>
      <Table.Header><Table.Row><Table.HeaderCell>Company</Table.HeaderCell><Table.HeaderCell>Access</Table.HeaderCell></Table.Row></Table.Header>
      <Table.Body>{companies.map(company => <Table.Row key={company.buyer_id}>
        <Table.Cell><Link className="font-medium hover:underline" to={companyPath(company)}>{company.name}</Link></Table.Cell>
        <Table.Cell><StatusBadge color={company.active ? "green" : "grey"}>{company.active ? "Active" : "Inactive"}</StatusBadge></Table.Cell>
      </Table.Row>)}</Table.Body>
    </Table></div> : <Text size="small" className="px-6 py-4 text-ui-fg-subtle">No company memberships.</Text>}
  </Container>;
}

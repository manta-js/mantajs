import { defineRouteConfig } from "@medusajs/admin-sdk";
import { createDataTableColumnHelper } from "@medusajs/ui";
import { Link } from "react-router-dom";
import { RemoteTable } from "../../../components/table";
import type { Row } from "../../../lib/api";

const columns = createDataTableColumnHelper<Row>();
const buyerColumns = [
  columns.accessor("first_name", {
    header: "Buyer",
    cell: ({ row: { original } }) => (
      <Link className="hover:underline" to={`/b2b/buyers/${original.id}`}>
        {[original.first_name, original.last_name].filter(Boolean).join(" ") ||
          original.email}
      </Link>
    ),
  }),
  columns.accessor("email", { header: "Email" }),
  columns.accessor("b2b_companies", {
    header: "Companies",
    cell: ({ row: { original } }) => (
      <ul>
        {(original.b2b_companies ?? []).map(
          (company: {
            buyer_id: string;
            company_id: string;
            name: string;
            active: boolean;
          }) => (
            <li key={company.buyer_id}>
              <Link
                className="hover:underline"
                to={`/b2b/companies/${company.company_id}`}
              >
                {company.name}
              </Link>
              {!company.active && " (Inactive)"}
            </li>
          ),
        )}
      </ul>
    ),
  }),
];

const BuyersPage = () => (
  <RemoteTable
    title="Buyers"
    description="Open a company to manage its buyers and their access."
    path="/admin/b2b/buyers"
    collection="customers"
    columns={buyerColumns}
    pageSize={20}
  />
);

export default BuyersPage;
export const config = defineRouteConfig({ label: "Buyers", rank: 3 });
export const handle = { breadcrumb: () => "Buyers" };

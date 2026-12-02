import { defineWidgetConfig } from "@medusajs/admin-sdk";
import type {
  DetailWidgetProps,
  AdminCustomer,
} from "@medusajs/framework/types";
import { Container, Heading, Skeleton, Text } from "@medusajs/ui";
import { Link } from "react-router-dom";
import { ErrorState } from "../components/table";
import { Row, useResource } from "../lib/api";
const CustomerCompanies = ({ data }: DetailWidgetProps<AdminCustomer>) => {
  const resource = useResource(`/admin/b2b/customers/${data.id}/companies`);
  return (
    <Container className="flex flex-col gap-y-4">
      <Heading level="h2">Company memberships</Heading>
      <Text size="small" className="text-ui-fg-subtle">
        This customer is a person. Company memberships authorize business
        purchases without changing their personal account or customer groups.
      </Text>
      {resource.error ? (
        <ErrorState message={resource.error} retry={resource.refresh} />
      ) : resource.loading ? (
        <Skeleton className="h-16 w-full" />
      ) : resource.data?.companies.length ? (
        <ul className="flex flex-col gap-y-2">
          {(resource.data.companies as Row[]).map((company) => (
            <li key={company.id}>
              <Link
                className="text-sm text-ui-fg-interactive hover:underline"
                to={`/b2b/companies/${company.id}`}
              >
                {company.name}
              </Link>
              {company.status === "suspended" && (
                <Text as="span" size="small" className="ml-2 text-ui-fg-subtle">
                  Suspended
                </Text>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <Text size="small" className="text-ui-fg-subtle">
          No active company memberships. This customer can still make personal
          purchases.
        </Text>
      )}
    </Container>
  );
};
export default CustomerCompanies;
export const config = defineWidgetConfig({
  id: "b2b-core:customer-companies",
  zone: "customer.details",
});

import { defineWidgetConfig } from "@medusajs/admin-sdk";
import type { DetailWidgetProps, AdminOrder } from "@medusajs/framework/types";
import { Container, Heading, Skeleton, Text } from "@medusajs/ui";
import { Link, useLocation } from "react-router-dom";
import { ErrorState } from "../components/table";
import { date, useResource } from "../lib/api";
const OrderCompany = (props: DetailWidgetProps<AdminOrder>) => {
  // Router location already excludes the configured Admin basename. Hide the
  // entire resource-owning child on native personal orders, before any request.
  const { pathname } = useLocation();
  if (!/^\/b2b\/orders(?:\/|$)/.test(pathname)) return null;
  return <CompanyOrderContext {...props} />;
};

const CompanyOrderContext = ({ data }: DetailWidgetProps<AdminOrder>) => {
  const resource = useResource(`/admin/b2b/orders/${data.id}/context`);
  if (resource.loading)
    return (
      <Container>
        <Skeleton className="h-24 w-full" />
      </Container>
    );
  if (resource.error)
    return (
      <Container>
        <ErrorState message={resource.error} retry={resource.refresh} />
      </Container>
    );
  const ctx = resource.data?.b2b_context;
  if (!ctx) return null;
  const company = resource.data?.company;
  const snapshot = ctx.snapshot?.company;
  return (
    <Container className="flex flex-col gap-y-4">
      <div>
        <Heading level="h2">B2B order</Heading>
        <Link
          className="text-sm font-medium text-ui-fg-interactive hover:underline"
          to={`/b2b/companies/${ctx.company_id}`}
        >
          {snapshot?.name || company?.name || "Company"}
        </Link>
      </div>
      <dl className="grid grid-cols-1 gap-y-3 text-sm">
        <div>
          <dt className="text-ui-fg-subtle">
            {snapshot?.name ? "Company at purchase" : "Company (current name)"}
          </dt>
          <dd>{snapshot?.name || company?.name || "—"}</dd>
        </div>
        <div>
          <dt className="text-ui-fg-subtle">Transaction contact</dt>
          <dd>{ctx.snapshot?.contact_email || data.email || "—"}</dd>
        </div>
        <div>
          <dt className="text-ui-fg-subtle">Origin</dt>
          <dd className="capitalize">{ctx.origin || "legacy"}</dd>
        </div>
        <div>
          <dt className="text-ui-fg-subtle">Placed by</dt>
          <dd>
            {ctx.placed_by_actor_type === "user"
              ? "Merchant"
              : ctx.placed_by_actor_type === "customer"
                ? "Company employee"
                : ctx.placed_by_actor_type === "system"
                  ? "System"
                  : "Historical attribution"}
          </dd>
        </div>
        <div>
          <dt className="text-ui-fg-subtle">Created</dt>
          <dd>{date(data.created_at)}</dd>
        </div>
      </dl>
      <Text size="small" className="text-ui-fg-subtle">
        The company owns this purchase. Payments, fulfillment and returns use
        the native order below.
      </Text>
      <Link
        className="text-sm text-ui-fg-interactive hover:underline"
        to="/b2b/orders"
      >
        Back to B2B orders
      </Link>
    </Container>
  );
};
export default OrderCompany;
export const config = defineWidgetConfig({
  id: "b2b-core:order-company",
  zone: "order.details.side",
});

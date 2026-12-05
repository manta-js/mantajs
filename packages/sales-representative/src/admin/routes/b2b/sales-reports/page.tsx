import { useSalesPortfolio } from "@mantajs/core/admin-sales";
import { useState } from "react";
import { defineRouteConfig } from "@medusajs/admin-sdk";
import {
  Badge,
  Container,
  Heading,
  Input,
  Label,
  Select,
  Table,
  Text,
} from "@medusajs/ui";
import { money, personName, type Row, useResource } from "../../../lib/api";
import {
  EmptyState,
  ErrorState,
  LoadingState,
} from "../../../components/states";

const SalesReports = () => {
  const [view, setView] = useState("current");
  const [attribution, setAttribution] = useState("associated");
  const [representative, setRepresentative] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [currency, setCurrency] = useState("all");
  const portfolio = useSalesPortfolio();
  const context = portfolio.context;
  const representatives = portfolio.representatives;
  const selectedRepresentative =
    representative ||
    (portfolio.selected === "mine"
      ? context?.user_id
      : portfolio.selected.startsWith("user:")
        ? portfolio.selected.slice(5)
        : "all") ||
    "all";
  const params = new URLSearchParams({
    view,
    ...(view === "historical" ? { attribution } : {}),
    ...(selectedRepresentative === "all" ? { portfolio: "all" } : {}),
    ...(selectedRepresentative !== "all"
      ? { sales_representative_id: selectedRepresentative }
      : {}),
    ...(from ? { from: new Date(`${from}T00:00:00.000Z`).toISOString() } : {}),
    ...(to
      ? {
          to: new Date(
            new Date(`${to}T00:00:00.000Z`).getTime() + 86400000,
          ).toISOString(),
        }
      : {}),
    ...(currency !== "all" ? { currency_code: currency } : {}),
  });
  const report = useResource(
    portfolio.loading || portfolio.error
      ? null
      : `/admin/b2b/sales-representative-reports?${params}`,
  );
  const rows: Row[] = report.data?.rows || [];
  const totals: Row[] = report.data?.totals || [];
  const nativeOrderCount = report.data?.native_orders?.count ?? 0;
  return (
    <div className="flex flex-col gap-4">
      <Container>
        <Heading>Sales reporting</Heading>
        <Text size="small" className="text-ui-fg-subtle">
          {view === "current"
            ? "Activity for the companies in each current portfolio, including their earlier orders."
            : "Attribution recorded when each commercial fact was committed. Portfolio transfers do not rewrite these results."}
        </Text>
        <div className="mt-4 flex flex-wrap items-end gap-4">
          <div className="flex flex-col gap-2">
            <Label>Report view</Label>
            <Select value={view} onValueChange={setView}>
              <Select.Trigger aria-label="Report view" className="w-72">
                <Select.Value />
              </Select.Trigger>
              <Select.Content>
                <Select.Item value="current">
                  Current portfolio activity
                </Select.Item>
                <Select.Item value="historical">
                  Historical attribution
                </Select.Item>
              </Select.Content>
            </Select>
          </div>
          {view === "historical" && (
            <div className="flex flex-col gap-2">
              <Label>Attribution basis</Label>
              <Select value={attribution} onValueChange={setAttribution}>
                <Select.Trigger aria-label="Attribution basis" className="w-72">
                  <Select.Value />
                </Select.Trigger>
                <Select.Content>
                  <Select.Item value="associated">
                    Associated representatives
                  </Select.Item>
                  <Select.Item value="responsible">
                    Responsible representative
                  </Select.Item>
                </Select.Content>
              </Select>
            </div>
          )}
          {context?.restricted ? (
            <Badge color="blue">My portfolio</Badge>
          ) : (
            <div className="flex flex-col gap-2">
              <Label>Representative</Label>
              <Select
                value={selectedRepresentative}
                onValueChange={setRepresentative}
              >
                <Select.Trigger
                  aria-label="Report representative"
                  className="w-56"
                >
                  <Select.Value />
                </Select.Trigger>
                <Select.Content>
                  <Select.Item value="all">All representatives</Select.Item>
                  {representatives.map((row: Row) => (
                    <Select.Item key={row.user_id} value={row.user_id}>
                      {personName(row.user || row)}
                    </Select.Item>
                  ))}
                </Select.Content>
              </Select>
            </div>
          )}
          <div className="flex flex-col gap-2">
            <Label htmlFor="report-from">From</Label>
            <Input
              id="report-from"
              type="date"
              value={from}
              onChange={(event) => setFrom(event.target.value)}
            />
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="report-to">To</Label>
            <Input
              id="report-to"
              type="date"
              value={to}
              onChange={(event) => setTo(event.target.value)}
            />
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="report-currency">Currency</Label>
            <Input
              id="report-currency"
              aria-label="Report currency"
              className="w-40"
              placeholder="All currencies"
              maxLength={3}
              value={currency === "all" ? "" : currency.toUpperCase()}
              onChange={(event) =>
                setCurrency(event.target.value.toLowerCase() || "all")
              }
            />
          </div>
        </div>
      </Container>
      {portfolio.error ? (
        <ErrorState message={portfolio.error} retry={portfolio.refresh} />
      ) : portfolio.loading || report.loading ? (
        <LoadingState />
      ) : report.error ? (
        <ErrorState message={report.error} retry={report.refresh} />
      ) : (
        <Container className="p-0">
          <div className="px-6 py-4">
            <Heading level="h2">
              {view === "current"
                ? "Current portfolio activity"
                : "Historical attribution"}
            </Heading>
            <Text size="small" className="text-ui-fg-subtle">
              Amounts remain separated by currency.{" "}
              {report.data?.non_additive
                ? "Shared attribution is non additive: global totals count each order once."
                : "Global totals count each order once. Unspecified individual responsibility stays in the shared or unattributed category."}
            </Text>
            {nativeOrderCount > 0 && (
              <Text size="small" className="text-ui-fg-subtle mt-2">
                Includes {nativeOrderCount} orders without a sales
                snapshot, using their creation date and current total. Their
                historical attribution is unknown.
              </Text>
            )}
          </div>
          {rows.length ? (
            <div className="overflow-x-auto">
              <Table>
                <Table.Header>
                  <Table.Row>
                    {[
                      "Representative",
                      "Currency",
                      "Orders",
                      "Order amount",
                      "Cancelled orders",
                      "Refunded amount",
                      "Quote requests",
                      "Sales proposals",
                      "Open follow ups",
                      "Overdue",
                    ].map((label) => (
                      <Table.HeaderCell key={label}>{label}</Table.HeaderCell>
                    ))}
                  </Table.Row>
                </Table.Header>
                <Table.Body>
                  {rows.map((row: Row, index: number) => (
                    <Table.Row
                      key={`${row.user_id || "unknown"}:${row.currency_code}:${index}`}
                    >
                      <Table.Cell>
                        {row.name ||
                          personName(row.user || row) ||
                          "Unknown attribution"}
                      </Table.Cell>
                      <Table.Cell>
                        {row.currency_code?.toUpperCase() || "—"}
                      </Table.Cell>
                      <Table.Cell>{row.orders_count ?? 0}</Table.Cell>
                      <Table.Cell>
                        {row.currency_code
                          ? money(row.orders_total, row.currency_code)
                          : "—"}
                      </Table.Cell>
                      <Table.Cell>{row.cancelled_orders_count ?? 0}</Table.Cell>
                      <Table.Cell>
                        {row.currency_code
                          ? money(row.refunds_total ?? "0", row.currency_code)
                          : "—"}
                      </Table.Cell>
                      <Table.Cell>{row.quote_requests_count ?? 0}</Table.Cell>
                      <Table.Cell>{row.sales_proposals_count ?? 0}</Table.Cell>
                      <Table.Cell>{row.open_followups ?? 0}</Table.Cell>
                      <Table.Cell>{row.overdue_followups ?? 0}</Table.Cell>
                    </Table.Row>
                  ))}
                </Table.Body>
              </Table>
            </div>
          ) : (
            <EmptyState
              title="No activity in this period"
              description="Try another period or portfolio. Facts before attribution was installed remain unknown."
            />
          )}
        </Container>
      )}
      {!report.loading && !report.error && totals.length > 0 && (
        <Container>
          <Heading level="h2">Distinct order totals</Heading>
          <div className="mt-4 flex flex-wrap gap-6">
            {totals.map((total) => (
              <div key={total.currency_code || total.id}>
                <Text size="small" className="text-ui-fg-subtle">
                  {total.currency_code?.toUpperCase() || "Unknown currency"}
                </Text>
                <Text weight="plus">
                  {total.currency_code
                    ? money(total.orders_total, total.currency_code)
                    : "—"}
                </Text>
                <Text size="small">
                  {total.orders_count ?? 0} distinct orders
                </Text>
                <Text size="small">
                  {total.cancelled_orders_count ?? 0} cancelled orders
                </Text>
                <Text size="small">
                  Refunded amount:{" "}
                  {total.currency_code
                    ? money(total.refunds_total ?? "0", total.currency_code)
                    : "—"}
                </Text>
              </div>
            ))}
          </div>
          <Text size="small" className="text-ui-fg-subtle mt-4">
            Follow up balances describe the current situation. Historical
            attribution records who was associated with each fact.
          </Text>
        </Container>
      )}
    </div>
  );
};
export default SalesReports;
export const config = defineRouteConfig({ label: "Sales reporting", rank: 21 });
export const handle = { breadcrumb: () => "Sales reporting" };

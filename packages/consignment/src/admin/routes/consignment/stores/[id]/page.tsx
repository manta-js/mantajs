import { CreateCount } from "../../../../components/create-count";
import { countStatus } from "../../../../lib/counts";
import { CreateReturn } from "../../../../components/create-return";
import type { Operation } from "../../../../lib/operations";
import { CreateSales } from "../../../../components/create-sales";
import { periodLabel } from "../../../../lib/sales";
import {
  Button,
  DropdownMenu,
  Container,
  Heading,
  Table,
  Tabs,
  Text,
} from "@medusajs/ui";
import { useQuery } from "@tanstack/react-query";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { sdk, type Store } from "../../../../lib/sdk";
import { LoadState } from "../../../../components/states";
import { useState } from "react";
import { CreateRequest } from "../../../../components/create-request";
import {
  dateLabel,
  operationLabel,
  type Request,
} from "../../../../lib/requests";
const StorePage = () => {
  const { id } = useParams();
  const [counting, setCounting] = useState(false);
  const [returning, setReturning] = useState(false);
  const [creating, setCreating] = useState(false);
  const [selling, setSelling] = useState(false);
  const [params, setParams] = useSearchParams();
  const operations = useQuery({
    queryKey: ["consignment", "operations", id],
    queryFn: () =>
      sdk.client.fetch<{ requests: Request[]; operations: Operation[] }>(
        `/admin/consignment/stores/${id}/operations`,
      ),
  });
  const store = useQuery({
    queryKey: ["consignment", "store", id],
    queryFn: () =>
      sdk.client.fetch<{ store: Store }>(`/admin/consignment/stores/${id}`),
  });
  const stock = useQuery({
    queryKey: ["consignment", "stock", id],
    queryFn: () =>
      sdk.client.fetch<{
        stock: { product: string; variant: string; quantity: number }[];
      }>(`/admin/consignment/stores/${id}/stock`),
  });
  return (
    <div className="flex flex-col gap-y-4">
      <Link className="text-ui-fg-subtle txt-small" to="/consignment">
        Back to Consignment
      </Link>
      <Container className="divide-y p-0">
        <LoadState
          pending={store.isPending}
          error={store.error}
          retry={store.refetch}
        />
        {store.data && (
          <div className="px-6 py-4">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <Heading>{store.data.store.name}</Heading>
              <div className="flex gap-2">
                <Button onClick={() => setCreating(true)}>
                  Create request
                </Button>
                <DropdownMenu>
                  <DropdownMenu.Trigger asChild>
                    <Button variant="secondary">Actions</Button>
                  </DropdownMenu.Trigger>
                  <DropdownMenu.Content>
                    <DropdownMenu.Item onClick={() => setCounting(true)}>
                      Count stock
                    </DropdownMenu.Item>
                    <DropdownMenu.Item onClick={() => setReturning(true)}>
                      Return items
                    </DropdownMenu.Item>
                    <DropdownMenu.Item onClick={() => setSelling(true)}>
                      Record sales
                    </DropdownMenu.Item>
                  </DropdownMenu.Content>
                </DropdownMenu>
              </div>
            </div>
            <Text className="text-ui-fg-subtle">
              {store.data.store.company.name}
            </Text>
            <Text size="small" className="text-ui-fg-subtle">
              Last sales period:{" "}
              {periodLabel(store.data.store.last_sales_period)}
            </Text>
          </div>
        )}
      </Container>
      {store.data && (
        <Container className="p-0">
          <Tabs
            value={params.get("tab") === "operations" ? "operations" : "stock"}
            onValueChange={(tab) => setParams({ tab })}
          >
            <Tabs.List className="px-6">
              <Tabs.Trigger value="stock">Stock</Tabs.Trigger>
              <Tabs.Trigger value="operations">Operations</Tabs.Trigger>
            </Tabs.List>
            <Tabs.Content value="stock">
              <LoadState
                pending={stock.isPending}
                error={stock.error}
                retry={stock.refetch}
              />
              {stock.data && (
                <div className="overflow-x-auto">
                  <Table>
                    <Table.Header>
                      <Table.Row>
                        <Table.HeaderCell>Product</Table.HeaderCell>
                        <Table.HeaderCell>Variant</Table.HeaderCell>
                        <Table.HeaderCell>Quantity</Table.HeaderCell>
                      </Table.Row>
                    </Table.Header>
                    <Table.Body>
                      {stock.data.stock.map((row, i) => (
                        <Table.Row key={i}>
                          <Table.Cell>{row.product}</Table.Cell>
                          <Table.Cell>{row.variant}</Table.Cell>
                          <Table.Cell>{row.quantity}</Table.Cell>
                        </Table.Row>
                      ))}
                    </Table.Body>
                  </Table>
                  {!stock.data.stock.length && (
                    <Text className="px-6 py-8 text-ui-fg-subtle">
                      No inventory at this store.
                    </Text>
                  )}
                </div>
              )}
            </Tabs.Content>
            <Tabs.Content value="operations">
              <LoadState
                pending={operations.isPending}
                error={operations.error}
                retry={operations.refetch}
              />
              {operations.data && (
                <div className="overflow-x-auto">
                  <Table>
                    <Table.Header>
                      <Table.Row>
                        <Table.HeaderCell>Type</Table.HeaderCell>
                        <Table.HeaderCell>Date</Table.HeaderCell>
                        <Table.HeaderCell>Summary</Table.HeaderCell>
                        <Table.HeaderCell>State</Table.HeaderCell>
                      </Table.Row>
                    </Table.Header>
                    <Table.Body>
                      {operations.data.operations.map((r) => (
                        <Table.Row key={r.id}>
                          <Table.Cell>
                            <Link
                              className="text-ui-fg-interactive"
                              to={`/consignment/operations/${r.id}`}
                            >
                              {r.type === "count"
                                ? "Count"
                                : r.type === "sales_report"
                                  ? "Sales report"
                                  : r.type === "return"
                                    ? "Return"
                                    : "Request"}
                            </Link>
                          </Table.Cell>
                          <Table.Cell>{dateLabel(r.created_at)}</Table.Cell>
                          <Table.Cell>
                            {r.lines
                              .map((l) =>
                                r.type === "count"
                                  ? `${l.variant} · ${r.lines.find((x) => x.variant_id === l.variant_id)?.counted} counted`
                                  : `${l.variant} × ${"quantity" in l ? l.quantity : 0}`,
                              )
                              .join(", ")}
                          </Table.Cell>
                          <Table.Cell>
                            {r.type === "count"
                              ? countStatus(r.status)
                              : r.type !== "request"
                                ? r.status.charAt(0).toUpperCase() +
                                  r.status.slice(1)
                                : operationLabel(r)}
                          </Table.Cell>
                        </Table.Row>
                      ))}
                    </Table.Body>
                  </Table>
                  {!operations.data.operations.length && (
                    <Text className="px-6 py-8 text-ui-fg-subtle">
                      No operations yet.
                    </Text>
                  )}
                </div>
              )}
            </Tabs.Content>
          </Tabs>
        </Container>
      )}
      {store.data && counting && (
        <CreateCount
          store={store.data.store}
          open={counting}
          onOpenChange={setCounting}
        />
      )}
      {store.data && returning && (
        <CreateReturn
          store={store.data.store}
          open={returning}
          onOpenChange={setReturning}
        />
      )}
      {store.data && selling && (
        <CreateSales
          store={store.data.store}
          open={selling}
          onOpenChange={setSelling}
        />
      )}
      {store.data && creating && (
        <CreateRequest
          store={store.data.store}
          open={creating}
          onOpenChange={setCreating}
        />
      )}
    </div>
  );
};
export default StorePage;

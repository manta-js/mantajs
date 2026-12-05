import { periodLabel } from "../../lib/sales";
import { defineRouteConfig } from "@medusajs/admin-sdk";
import { BuildingStorefront } from "@medusajs/icons";
import { Button, Container, Heading, Table, Text } from "@medusajs/ui";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Link } from "react-router-dom";
import { sdk, type Store } from "../../lib/sdk";
import { AddStore } from "../../components/add-store";
import { LoadState } from "../../components/states";
const Consignment = () => {
  const [open, setOpen] = useState(false);
  const stores = useQuery({
    queryKey: ["consignment", "stores"],
    queryFn: () =>
      sdk.client.fetch<{ stores: Store[] }>("/admin/consignment/stores"),
  });
  return (
    <>
      <Container className="divide-y p-0">
        <div className="flex items-center justify-between gap-x-4 px-6 py-4">
          <Heading>Consignment</Heading>
          <Button
            size="small"
            variant="secondary"
            onClick={() => setOpen(true)}
          >
            Add store
          </Button>
        </div>
        <LoadState
          pending={stores.isPending}
          error={stores.error}
          retry={stores.refetch}
        />
        {stores.data && (
          <div className="overflow-x-auto">
            <Table>
              <Table.Header>
                <Table.Row>
                  <Table.HeaderCell>Store</Table.HeaderCell>
                  <Table.HeaderCell>Company</Table.HeaderCell>
                  <Table.HeaderCell>Last sales period</Table.HeaderCell>
                </Table.Row>
              </Table.Header>
              <Table.Body>
                {stores.data.stores.map((s) => (
                  <Table.Row key={s.id}>
                    <Table.Cell>
                      <Link
                        className="text-ui-fg-interactive"
                        to={`/consignment/stores/${s.id}`}
                      >
                        {s.name}
                      </Link>
                    </Table.Cell>
                    <Table.Cell>{s.company.name}</Table.Cell>
                    <Table.Cell>{periodLabel(s.last_sales_period)}</Table.Cell>
                  </Table.Row>
                ))}
              </Table.Body>
            </Table>
            {!stores.data.stores.length && (
              <Text className="px-6 py-8 text-ui-fg-subtle">
                No consignment stores yet. Add your first store.
              </Text>
            )}
          </div>
        )}
      </Container>
      <AddStore open={open} onOpenChange={setOpen} />
    </>
  );
};
export const config = defineRouteConfig({
  label: "Consignment",
  icon: BuildingStorefront,
});
export default Consignment;

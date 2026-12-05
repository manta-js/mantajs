import { useState } from "react";
import {
  Badge,
  Button,
  Container,
  Drawer,
  Heading,
  Label,
  Select,
  Table,
  Text,
  toast,
  usePrompt,
} from "@medusajs/ui";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useParams } from "react-router-dom";
import { sdk } from "../lib/sdk";
import { dateLabel } from "../lib/requests";
import type { UnsoldReturn } from "../lib/returns";
import { LoadState } from "../components/states";
export const ReturnOperation = () => {
  const { id } = useParams();
  const client = useQueryClient();
  const prompt = usePrompt();
  const [drawer, setDrawer] = useState<"prepare" | null>(null);
  const [source, setSource] = useState("");
  const operation = useQuery({
    queryKey: ["consignment", "return", id],
    queryFn: () =>
      sdk.client.fetch<{ return: UnsoldReturn }>(
        `/admin/consignment/returns/${id}`,
      ),
  });
  const choices = useQuery({
    queryKey: ["consignment", "warehouses"],
    queryFn: () =>
      sdk.client.fetch<{
        warehouses: { id: string; name: string }[];
        default_source_id: string;
      }>("/admin/consignment/warehouses"),
    enabled: drawer === "prepare",
  });
  const sourceId =
    operation.data?.return.preparation_target_id ||
    source ||
    choices.data?.default_source_id ||
    "";
  const action = useMutation({
    mutationFn: (name: string) =>
      sdk.client.fetch<{ return: UnsoldReturn }>(
        `/admin/consignment/returns/${id}/${name}`,
        {
          method: "POST",
          body: name === "prepare" ? { target_location_id: sourceId } : {},
        },
      ),
    onSuccess: async (data, name) => {
      client.setQueryData(["consignment", "return", id], data);
      setDrawer(null);
      toast.success(
        (
          {
            prepare: "Shipment prepared",
            ship: "Shipment shipped",
            receive: "Receipt confirmed",
          } as Record<string, string>
        )[name],
      );
    },
    onSettled: async () => {
      await client.invalidateQueries({ queryKey: ["consignment"] });
      await client.invalidateQueries({ queryKey: ["inventory_items"] });
    },
  });
  const r = operation.data?.return;
  async function confirm(
    name: string,
    title: string,
    description: string,
    confirmText: string,
  ) {
    action.reset();
    if (
      await prompt({
        title,
        description,
        confirmText,
        cancelText: "Keep current state",
      })
    )
      action.mutate(name);
  }
  const error = action.error && (
    <Text role="alert" className="mt-4 text-ui-fg-error">
      {action.error.message}
    </Text>
  );
  const lines = r && (
    <Table>
      <Table.Header>
        <Table.Row>
          <Table.HeaderCell>Product</Table.HeaderCell>
          <Table.HeaderCell>Variant</Table.HeaderCell>
          <Table.HeaderCell>Quantity</Table.HeaderCell>
        </Table.Row>
      </Table.Header>
      <Table.Body>
        {r.lines.map((l) => (
          <Table.Row key={l.variant_id}>
            <Table.Cell>{l.product}</Table.Cell>
            <Table.Cell>{l.variant}</Table.Cell>
            <Table.Cell>{l.quantity}</Table.Cell>
          </Table.Row>
        ))}
      </Table.Body>
    </Table>
  );
  function open(next: "prepare") {
    action.reset();
    setDrawer(next);
  }
  return (
    <div className="flex flex-col gap-y-4">
      <Link
        className="text-ui-fg-subtle txt-small"
        to={
          r
            ? `/consignment/stores/${r.store.id}?tab=operations`
            : "/consignment"
        }
      >
        Back to store
      </Link>
      <LoadState
        pending={operation.isPending}
        error={operation.error}
        retry={operation.refetch}
      />
      {r && (
        <>
          <Container>
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="space-y-2">
                <Heading>Unsold return</Heading>
                <Badge>
                  {r.status.charAt(0).toUpperCase() + r.status.slice(1)}
                </Badge>
                <Text>
                  {r.company.name} · {r.store.name}
                </Text>
              </div>
              <div className="flex flex-wrap gap-2">
                {!r.shipment && (
                  <Button
                    isLoading={action.isPending}
                    onClick={() => open("prepare")}
                  >
                    Prepare
                  </Button>
                )}
                {r.shipment && !r.shipment.shipped_at && (
                  <Button
                    isLoading={action.isPending}
                    onClick={() =>
                      confirm(
                        "ship",
                        "Ship return?",
                        "All prepared items will leave this store for the selected warehouse.",
                        "Confirm shipment",
                      )
                    }
                  >
                    Ship
                  </Button>
                )}
                {r.shipment?.shipped_at && !r.shipment.delivered_at && (
                  <Button
                    isLoading={action.isPending}
                    onClick={() =>
                      confirm(
                        "receive",
                        "Confirm complete receipt?",
                        "Confirm that the warehouse received every returned item. Partial receipt is unavailable.",
                        "Confirm receipt",
                      )
                    }
                  >
                    Confirm receipt
                  </Button>
                )}
              </div>
            </div>
            <Text className="mt-4">
              Created by {r.creator.name} on {dateLabel(r.created_at)}
            </Text>
            {!drawer && error}
          </Container>
          <Container className="p-0">
            <div className="overflow-x-auto">{lines}</div>
          </Container>
          {r.shipment && (
            <Container>
              <Heading level="h2">Shipment</Heading>
              <div className="mt-4 space-y-2">
                <Text>
                  {r.shipment.source?.name} → {r.shipment.target?.name}
                </Text>
                <Text>Prepared on {dateLabel(r.shipment.packed_at)}</Text>
                {r.shipment.shipped_at && (
                  <Text>Shipped on {dateLabel(r.shipment.shipped_at)}</Text>
                )}
                {r.shipment.delivered_at && (
                  <>
                    <Text>
                      Received on {dateLabel(r.shipment.delivered_at)}
                    </Text>
                    <Text>Complete receipt confirmed</Text>
                  </>
                )}
              </div>
            </Container>
          )}
          <Drawer
            open={!!drawer}
            onOpenChange={(value) => {
              if (!value && !action.isPending) setDrawer(null);
            }}
          >
            <Drawer.Content>
              <Drawer.Header>
                <Drawer.Title>Prepare return</Drawer.Title>
              </Drawer.Header>
              <Drawer.Body className="space-y-4 overflow-y-auto">
                <Text>
                  {r.company.name} · {r.store.name}
                </Text>
                <div className="overflow-x-auto">{lines}</div>
                <LoadState
                  pending={choices.isPending}
                  error={choices.error}
                  retry={choices.refetch}
                />
                <Label htmlFor="target-warehouse">Destination warehouse</Label>
                <Select
                  value={sourceId}
                  onValueChange={setSource}
                  disabled={action.isPending || r.logistics_started}
                >
                  <Select.Trigger id="target-warehouse">
                    <Select.Value placeholder="Select warehouse" />
                  </Select.Trigger>
                  <Select.Content>
                    {choices.data?.warehouses.map((w) => (
                      <Select.Item key={w.id} value={w.id}>
                        {w.name}
                      </Select.Item>
                    ))}
                  </Select.Content>
                </Select>
                <Text>
                  All return items will be reserved at this store. The
                  destination receives stock only after complete receipt.
                </Text>
                {error}
              </Drawer.Body>
              <Drawer.Footer>
                <Button
                  variant="secondary"
                  disabled={action.isPending}
                  onClick={() => setDrawer(null)}
                >
                  Keep current state
                </Button>
                <Button
                  isLoading={action.isPending}
                  disabled={!sourceId || !!choices.error}
                  onClick={() => action.mutate(drawer!)}
                >
                  Prepare shipment
                </Button>
              </Drawer.Footer>
            </Drawer.Content>
          </Drawer>
        </>
      )}
    </div>
  );
};

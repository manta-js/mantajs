import { CountOperation } from "../../../../components/count-operation";
import { ReturnOperation } from "../../../../components/return-operation";
import { SalesOperation } from "../../../../components/sales-operation";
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
  Textarea,
  toast,
  usePrompt,
} from "@medusajs/ui";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useParams } from "react-router-dom";
import { sdk } from "../../../../lib/sdk";
import {
  dateLabel,
  operationLabel,
  type Request,
} from "../../../../lib/requests";
import { LoadState } from "../../../../components/states";
const RequestOperation = () => {
  const { id } = useParams();
  const client = useQueryClient();
  const prompt = usePrompt();
  const [drawer, setDrawer] = useState<"reject" | "prepare" | null>(null);
  const [reason, setReason] = useState("");
  const [source, setSource] = useState("");
  const operation = useQuery({
    queryKey: ["consignment", "request", id],
    queryFn: () =>
      sdk.client.fetch<{ request: Request }>(
        `/admin/consignment/requests/${id}`,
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
    operation.data?.request.preparation_source_id ||
    source ||
    choices.data?.default_source_id ||
    "";
  const action = useMutation({
    mutationFn: (name: string) =>
      sdk.client.fetch<{ request: Request }>(
        `/admin/consignment/requests/${id}/${name}`,
        {
          method: "POST",
          body:
            name === "reject"
              ? { reason }
              : name === "prepare"
                ? { source_location_id: sourceId }
                : {},
        },
      ),
    onSuccess: async (data, name) => {
      client.setQueryData(["consignment", "request", id], data);
      setDrawer(null);
      toast.success(
        (
          {
            submit: "Request submitted",
            approve: "Request approved",
            reject: "Request rejected",
            cancel: "Request cancelled",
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
  const r = operation.data?.request;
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
  function open(next: "reject" | "prepare") {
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
                <Heading>Consignment request</Heading>
                <Badge>{operationLabel(r)}</Badge>
                <Text>
                  {r.company.name} · {r.store.name}
                </Text>
              </div>
              <div className="flex flex-wrap gap-2">
                {r.status === "draft" && (
                  <Button
                    isLoading={action.isPending}
                    onClick={() => action.mutate("submit")}
                  >
                    Submit
                  </Button>
                )}
                {r.status === "submitted" && (
                  <>
                    <Button
                      isLoading={action.isPending}
                      onClick={() =>
                        confirm(
                          "approve",
                          "Approve request?",
                          "Approval freezes the partner and all requested lines. Stock will remain unchanged.",
                          "Confirm approval",
                        )
                      }
                    >
                      Approve
                    </Button>
                    <Button
                      variant="secondary"
                      disabled={action.isPending}
                      onClick={() => open("reject")}
                    >
                      Reject
                    </Button>
                  </>
                )}
                {r.status === "approved" && !r.shipment && (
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
                        "Ship request?",
                        "All prepared items will leave the source warehouse.",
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
                        "Confirm that the store received every item in this shipment. Partial receipt is unavailable.",
                        "Confirm receipt",
                      )
                    }
                  >
                    Confirm receipt
                  </Button>
                )}
                {["draft", "submitted", "approved"].includes(r.status) &&
                  !r.logistics_started && (
                    <Button
                      variant="secondary"
                      disabled={action.isPending}
                      onClick={() =>
                        confirm(
                          "cancel",
                          "Cancel request?",
                          "This request will be cancelled. Any recorded approval will remain in its history.",
                          "Cancel request",
                        )
                      }
                    >
                      Cancel request
                    </Button>
                  )}
              </div>
            </div>
            {r.approval && (
              <Text className="mt-4">
                Approved by {r.approval.actor.name} on{" "}
                {dateLabel(r.approval.date)}
              </Text>
            )}
            {r.rejection && (
              <div className="mt-4 space-y-2">
                <Text>
                  Rejected by {r.rejection.actor.name} on{" "}
                  {dateLabel(r.rejection.date)}
                </Text>
                <Text>Reason: {r.rejection.reason}</Text>
              </div>
            )}
            {r.cancelled_at && (
              <Text className="mt-4">
                Cancelled on {dateLabel(r.cancelled_at)}
              </Text>
            )}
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
                <Drawer.Title>
                  {drawer === "reject" ? "Reject request" : "Prepare shipment"}
                </Drawer.Title>
              </Drawer.Header>
              <Drawer.Body className="space-y-4 overflow-y-auto">
                <Text>
                  {r.company.name} · {r.store.name}
                </Text>
                <div className="overflow-x-auto">{lines}</div>
                {drawer === "reject" ? (
                  <div className="space-y-2">
                    <Label htmlFor="rejection-reason">Rejection reason</Label>
                    <Textarea
                      id="rejection-reason"
                      required
                      maxLength={2000}
                      value={reason}
                      onChange={(e) => setReason(e.target.value)}
                      disabled={action.isPending}
                    />
                  </div>
                ) : (
                  <>
                    <LoadState
                      pending={choices.isPending}
                      error={choices.error}
                      retry={choices.refetch}
                    />
                    <Label htmlFor="source-warehouse">Source warehouse</Label>
                    <Select
                      value={sourceId}
                      onValueChange={setSource}
                      disabled={action.isPending || r.logistics_started}
                    >
                      <Select.Trigger id="source-warehouse">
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
                      All requested items will be reserved at this warehouse.
                      Stock reaches the store only after complete receipt.
                    </Text>
                  </>
                )}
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
                  disabled={
                    drawer === "reject"
                      ? !reason.trim()
                      : !sourceId || !!choices.error
                  }
                  onClick={() => action.mutate(drawer!)}
                >
                  {drawer === "reject"
                    ? "Confirm rejection"
                    : "Prepare shipment"}
                </Button>
              </Drawer.Footer>
            </Drawer.Content>
          </Drawer>
        </>
      )}
    </div>
  );
};
const OperationPage = () => {
  const { id } = useParams();
  return id?.startsWith("ccount_") ? (
    <CountOperation />
  ) : id?.startsWith("cret_") ? (
    <ReturnOperation />
  ) : id?.startsWith("csale_") ? (
    <SalesOperation />
  ) : (
    <RequestOperation />
  );
};
export default OperationPage;

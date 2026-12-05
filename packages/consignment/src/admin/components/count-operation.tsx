import { useState } from "react";
import {
  Badge,
  Button,
  Container,
  Drawer,
  Heading,
  Label,
  Table,
  Text,
  Textarea,
  toast,
  usePrompt,
} from "@medusajs/ui";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useParams } from "react-router-dom";
import { sdk } from "../lib/sdk";
import { dateLabel } from "../lib/requests";
import { countStatus, type StockCount } from "../lib/counts";
import { LoadState } from "./states";
export function CountOperation() {
  const { id } = useParams(),
    client = useQueryClient(),
    prompt = usePrompt();
  const [open, setOpen] = useState(false),
    [reason, setReason] = useState("");
  const operation = useQuery({
    queryKey: ["consignment", "count", id],
    queryFn: () =>
      sdk.client.fetch<{ count: StockCount }>(
        `/admin/consignment/counts/${id}`,
      ),
  });
  const action = useMutation({
    mutationFn: (name: "validate" | "explain") =>
      sdk.client.fetch<{ count: StockCount }>(
        `/admin/consignment/counts/${id}/${name}`,
        { method: "POST", body: name === "explain" ? { reason } : {} },
      ),
    onSuccess: (data, name) => {
      client.setQueryData(["consignment", "count", id], data);
      setOpen(false);
      toast.success(
        name === "validate" ? "Stock count validated" : "Variance explained",
      );
    },
    onSettled: async () => {
      await client.invalidateQueries({ queryKey: ["consignment"] });
      await client.invalidateQueries({ queryKey: ["inventory_items"] });
    },
  });
  const r = operation.data?.count;
  const error = action.error && (
    <Text role="alert" className="text-ui-fg-error">
      {action.error.message}
    </Text>
  );
  async function validate() {
    action.reset();
    if (
      await prompt({
        title: "Validate stock count?",
        description:
          "Set native Inventory to the counted quantities once. Expected and counted values remain in history. Inventory changes since the snapshot will block validation. Variances require a separate human explanation.",
        confirmText: "Validate count",
        cancelText: "Keep draft",
      })
    )
      action.mutate("validate");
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
                <Heading>Stock count</Heading>
                <Badge>{countStatus(r.status)}</Badge>
                <Text>
                  {r.company.name} · {r.store.name}
                </Text>
              </div>
              {r.status === "draft" ? (
                <Button isLoading={action.isPending} onClick={validate}>
                  Validate
                </Button>
              ) : r.status === "to_reconcile" ? (
                <Button
                  disabled={action.isPending}
                  onClick={() => {
                    action.reset();
                    setOpen(true);
                  }}
                >
                  Explain variance
                </Button>
              ) : null}
            </div>
            <Text className="mt-4">
              Count snapshot by {r.creator.name} on {dateLabel(r.counted_at)}{" "}
              (UTC audit day {r.counted_at.slice(0, 10)})
            </Text>
            <Text>
              Expected is the native stocked quantity at the snapshot time.
              Validation preserves native reservations.
            </Text>
            {r.validated_at && (
              <Text className="mt-4">
                Validated by {r.validation_actor?.name} on{" "}
                {dateLabel(r.validated_at)}
              </Text>
            )}
            {r.explanation && (
              <div className="mt-4 space-y-2">
                <Text>Reason: {r.explanation.reason}</Text>
                <Text>
                  Explained by {r.explanation.actor.name} on{" "}
                  {dateLabel(r.explanation.date)}
                </Text>
                <Text>Variance explanation did not change stock.</Text>
              </div>
            )}
            {!open && error}
          </Container>
          <Container className="p-0">
            <div className="overflow-x-auto">
              <Table>
                <Table.Header>
                  <Table.Row>
                    {[
                      "Product",
                      "Variant",
                      "Expected",
                      "Counted",
                      "Variance",
                    ].map((h) => (
                      <Table.HeaderCell key={h}>{h}</Table.HeaderCell>
                    ))}
                  </Table.Row>
                </Table.Header>
                <Table.Body>
                  {r.lines.map((l) => (
                    <Table.Row key={l.variant_id}>
                      <Table.Cell>{l.product}</Table.Cell>
                      <Table.Cell>{l.variant}</Table.Cell>
                      <Table.Cell>{l.expected}</Table.Cell>
                      <Table.Cell>{l.counted}</Table.Cell>
                      <Table.Cell>
                        {l.variance > 0 ? `+${l.variance}` : l.variance}
                      </Table.Cell>
                    </Table.Row>
                  ))}
                </Table.Body>
              </Table>
            </div>
          </Container>
          <Drawer
            open={open}
            onOpenChange={(v) => {
              if (!action.isPending) setOpen(v);
            }}
          >
            <Drawer.Content>
              <Drawer.Header>
                <Drawer.Title>Explain variance</Drawer.Title>
              </Drawer.Header>
              <Drawer.Body className="space-y-4">
                <Text>
                  Record the human explanation for this variance. This resolves
                  the count without another inventory adjustment or Order.
                </Text>
                <Label htmlFor="variance-reason">Variance reason</Label>
                <Textarea
                  id="variance-reason"
                  required
                  maxLength={2000}
                  placeholder="Enter the confirmed reason"
                  value={reason}
                  disabled={action.isPending}
                  onChange={(e) => setReason(e.target.value)}
                />
                {error}
              </Drawer.Body>
              <Drawer.Footer>
                <Button
                  variant="secondary"
                  disabled={action.isPending}
                  onClick={() => setOpen(false)}
                >
                  Cancel
                </Button>
                <Button
                  isLoading={action.isPending}
                  disabled={!reason.trim()}
                  onClick={() => action.mutate("explain")}
                >
                  Save explanation
                </Button>
              </Drawer.Footer>
            </Drawer.Content>
          </Drawer>
        </>
      )}
    </div>
  );
}

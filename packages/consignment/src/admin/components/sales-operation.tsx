import {
  Badge,
  Button,
  Container,
  Heading,
  Table,
  Text,
  toast,
  usePrompt,
} from "@medusajs/ui";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useParams } from "react-router-dom";
import { sdk } from "../lib/sdk";
import { dateLabel, stateLabel } from "../lib/requests";
import type { SalesReport } from "../lib/sales";
import { LoadState } from "./states";
export function SalesOperation() {
  const { id } = useParams(),
    client = useQueryClient(),
    prompt = usePrompt();
  const report = useQuery({
    queryKey: ["consignment", "sales", id],
    queryFn: () =>
      sdk.client.fetch<{ report: SalesReport }>(
        `/admin/consignment/sales-reports/${id}`,
      ),
  });
  const validate = useMutation({
    mutationFn: () =>
      sdk.client.fetch<{ report: SalesReport }>(
        `/admin/consignment/sales-reports/${id}/validate`,
        { method: "POST", body: {} },
      ),
    onSuccess: (data) => {
      client.setQueryData(["consignment", "sales", id], data);
      toast.success("Sales report validated");
    },
    onSettled: async () => {
      await client.invalidateQueries({ queryKey: ["consignment"] });
      await client.invalidateQueries({ queryKey: ["inventory_items"] });
    },
  });
  const r = report.data?.report;
  async function confirm() {
    if (!r) return;
    validate.reset();
    if (
      await prompt({
        title: "Validate sales report?",
        description: `${r.store.name} · ${r.period_start} to ${r.period_end} (inclusive UTC). ${r.lines.map((l) => `${l.product} / ${l.variant} × ${l.quantity}`).join(", ")}. One order will be recorded and these quantities deducted from the store.`,
        confirmText: "Confirm validation",
        cancelText: "Keep draft",
      })
    )
      validate.mutate();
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
        pending={report.isPending}
        error={report.error}
        retry={report.refetch}
      />
      {r && (
        <>
          <Container>
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="space-y-2">
                <Heading>Sales report</Heading>
                <Badge>{stateLabel(r.status)}</Badge>
                <Text>
                  {r.company.name} · {r.store.name}
                </Text>
                <Text>
                  Period: {r.period_start} – {r.period_end} (inclusive UTC)
                </Text>
                <Text>
                  Declared by {r.declarant.name} on {dateLabel(r.declared_at)}
                </Text>
                {r.validated_at && (
                  <Text>Validated on {dateLabel(r.validated_at)}</Text>
                )}
              </div>
              {r.status === "draft" ? (
                <Button isLoading={validate.isPending} onClick={confirm}>
                  Validate
                </Button>
              ) : (
                r.order && (
                  <Button asChild>
                    <Link to={`/orders/${r.order.id}`}>View order</Link>
                  </Button>
                )
              )}
            </div>
            {validate.error && (
              <Text role="alert" className="mt-4 text-ui-fg-error">
                {validate.error.message}
              </Text>
            )}
          </Container>
          <Container className="p-0">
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
                  {r.lines.map((l) => (
                    <Table.Row key={l.variant_id}>
                      <Table.Cell>{l.product}</Table.Cell>
                      <Table.Cell>{l.variant}</Table.Cell>
                      <Table.Cell>{l.quantity}</Table.Cell>
                    </Table.Row>
                  ))}
                </Table.Body>
              </Table>
            </div>
          </Container>
          {r.status === "validated" && r.order && (
            <Container>
              <Heading level="h2">Order</Heading>
              <Text className="mt-4">
                {new Intl.NumberFormat("en-GB", {
                  style: "currency",
                  currency: r.order.currency_code,
                }).format(Number(r.order.total))}
              </Text>
            </Container>
          )}
        </>
      )}
    </div>
  );
}

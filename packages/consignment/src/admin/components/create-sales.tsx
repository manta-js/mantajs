import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Button, FocusModal, Heading, Input, Label, Text } from "@medusajs/ui";
import { useNavigate } from "react-router-dom";
import { sdk, type Store } from "../lib/sdk";
import type { SalesReport } from "../lib/sales";
import { LoadState } from "./states";
type Variant = {
  id: string;
  title: string;
  sku: string | null;
  product: { title: string };
};
export function CreateSales({
  store,
  open,
  onOpenChange,
}: {
  store: Store;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const navigate = useNavigate();
  const client = useQueryClient();
  const today = new Date().toISOString().slice(0, 10);
  const [start, setStart] = useState(today);
  const [end, setEnd] = useState(today);
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<Variant | null>(null);
  const [quantity, setQuantity] = useState("1");
  const [lines, setLines] = useState<{ variant: Variant; quantity: number }[]>(
    [],
  );
  const [key] = useState(() => crypto.randomUUID());
  const [error, setError] = useState("");
  const variants = useQuery({
    queryKey: ["consignment", "variants", search],
    queryFn: () =>
      sdk.client.fetch<{ variants: Variant[] }>(
        `/admin/consignment/variants?q=${encodeURIComponent(search)}`,
      ),
    enabled: open,
  });
  const create = useMutation({
    mutationFn: () =>
      sdk.client.fetch<{ report: SalesReport }>(
        "/admin/consignment/sales-reports",
        {
          method: "POST",
          body: {
            stock_location_id: store.id,
            operation_key: key,
            period_start: start,
            period_end: end,
            lines: lines.map((l) => ({
              variant_id: l.variant.id,
              quantity: l.quantity,
            })),
          },
        },
      ),
    onSuccess: async ({ report }) => {
      await client.invalidateQueries({
        queryKey: ["consignment", "operations", store.id],
      });
      onOpenChange(false);
      navigate(`/consignment/operations/${report.id}`);
    },
  });
  function addLine() {
    const n = Number(quantity);
    if (!selected || !Number.isSafeInteger(n) || n <= 0 || n > 2147483647) {
      setError("Choose a variant and enter a positive whole quantity.");
      return;
    }
    if (lines.some((l) => l.variant.id === selected.id)) {
      setError("This variant is already in the report.");
      return;
    }
    setLines([...lines, { variant: selected, quantity: n }]);
    setSelected(null);
    setQuantity("1");
    setError("");
  }
  return (
    <FocusModal
      open={open}
      onOpenChange={(value) => {
        if (!create.isPending) onOpenChange(value);
      }}
    >
      <FocusModal.Content>
        <form
          className="flex h-full flex-col"
          onSubmit={(e) => {
            e.preventDefault();
            if (lines.length && !create.isPending) create.mutate();
          }}
        >
          <FocusModal.Header>
            <Button
              type="button"
              size="small"
              variant="secondary"
              disabled={create.isPending}
              onClick={() => onOpenChange(false)}
            >
              Cancel
            </Button>
            <Button
              size="small"
              type="submit"
              isLoading={create.isPending}
              disabled={!lines.length}
            >
              Save sales report
            </Button>
          </FocusModal.Header>
          <FocusModal.Body className="overflow-y-auto">
            <div className="mx-auto flex w-full max-w-xl flex-col gap-y-6 px-6 py-12">
              <FocusModal.Title asChild>
                <Heading>Record sales</Heading>
              </FocusModal.Title>
              <FocusModal.Description asChild>
                <Text>
                  {store.company.name} · {store.name}
                </Text>
              </FocusModal.Description>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <Label htmlFor="period-start">Period start (UTC)</Label>
                  <Input
                    id="period-start"
                    type="date"
                    required
                    value={start}
                    max={end}
                    onChange={(e) => setStart(e.target.value)}
                    disabled={create.isPending}
                  />
                </div>
                <div>
                  <Label htmlFor="period-end">Period end (UTC)</Label>
                  <Input
                    id="period-end"
                    type="date"
                    required
                    min={start}
                    value={end}
                    onChange={(e) => setEnd(e.target.value)}
                    disabled={create.isPending}
                  />
                </div>
              </div>
              <div className="space-y-2">
                <Label htmlFor="variant-search">Search variants</Label>
                <Input
                  id="variant-search"
                  placeholder="Product, variant or SKU"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  disabled={create.isPending}
                />
                <LoadState
                  pending={variants.isPending}
                  error={variants.error}
                  retry={variants.refetch}
                />
                <div className="max-h-48 overflow-y-auto space-y-2">
                  {variants.data?.variants
                    .filter((v) => !lines.some((l) => l.variant.id === v.id))
                    .map((v) => (
                      <Button
                        key={v.id}
                        type="button"
                        variant={
                          selected?.id === v.id ? "secondary" : "transparent"
                        }
                        className="w-full justify-start"
                        disabled={create.isPending}
                        onClick={() => setSelected(v)}
                      >
                        {v.product.title} / {v.title}
                        {v.sku ? ` · ${v.sku}` : ""}
                      </Button>
                    ))}
                  {variants.data && !variants.data.variants.length && (
                    <Text size="small">No matching variants.</Text>
                  )}
                </div>
                {selected && (
                  <Text size="small">
                    Selected: {selected.product.title} / {selected.title}
                  </Text>
                )}
              </div>
              <div className="space-y-2">
                <Label htmlFor="request-quantity">Quantity</Label>
                <Input
                  id="request-quantity"
                  type="number"
                  min={1}
                  max={2147483647}
                  step={1}
                  value={quantity}
                  onChange={(e) => setQuantity(e.target.value)}
                  disabled={create.isPending}
                />
              </div>
              <Button
                type="button"
                variant="secondary"
                disabled={!selected || create.isPending}
                onClick={addLine}
              >
                Add line
              </Button>
              {lines.map((l, i) => (
                <div
                  key={l.variant.id}
                  className="flex items-center justify-between gap-4"
                >
                  <Text>
                    {l.variant.product.title} / {l.variant.title} × {l.quantity}
                  </Text>
                  <Button
                    type="button"
                    variant="transparent"
                    size="small"
                    aria-label={`Remove ${l.variant.title}`}
                    disabled={create.isPending}
                    onClick={() => setLines(lines.filter((_, j) => i !== j))}
                  >
                    Remove
                  </Button>
                </div>
              ))}
              {(error || create.error) && (
                <Text role="alert" className="text-ui-fg-error">
                  {error || create.error?.message}
                </Text>
              )}
            </div>
          </FocusModal.Body>
        </form>
      </FocusModal.Content>
    </FocusModal>
  );
}

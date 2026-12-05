import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Button, FocusModal, Heading, Input, Label, Text } from "@medusajs/ui";
import { useNavigate } from "react-router-dom";
import { sdk, type Store } from "../lib/sdk";
import type { StockCount } from "../lib/counts";
import { LoadState } from "./states";
type Variant = {
  id: string;
  title: string;
  product: { title: string };
  expected_quantity: number;
};
export function CreateCount({
  store,
  open,
  onOpenChange,
}: {
  store: Store;
  open: boolean;
  onOpenChange: (v: boolean) => void;
}) {
  const navigate = useNavigate(),
    client = useQueryClient();
  const [search, setSearch] = useState(""),
    [selected, setSelected] = useState<Variant | null>(null),
    [counted, setCounted] = useState("0"),
    [lines, setLines] = useState<{ variant: Variant; counted: number }[]>([]),
    [error, setError] = useState("");
  const [key] = useState(() => crypto.randomUUID());
  const variants = useQuery({
    queryKey: ["consignment", "count-variants", store.id, search],
    queryFn: () =>
      sdk.client.fetch<{ variants: Variant[] }>(
        `/admin/consignment/variants?count_store_id=${store.id}&q=${encodeURIComponent(search)}`,
      ),
    enabled: open,
  });
  const create = useMutation({
    mutationFn: () =>
      sdk.client.fetch<{ count: StockCount }>("/admin/consignment/counts", {
        method: "POST",
        body: {
          stock_location_id: store.id,
          operation_key: key,
          lines: lines.map((l) => ({
            variant_id: l.variant.id,
            counted: l.counted,
          })),
        },
      }),
    onSuccess: async ({ count }) => {
      await client.invalidateQueries({ queryKey: ["consignment"] });
      onOpenChange(false);
      navigate(`/consignment/operations/${count.id}`);
    },
  });
  function add() {
    const n = Number(counted);
    if (
      !selected ||
      counted === "" ||
      !Number.isSafeInteger(n) ||
      n < 0 ||
      n > 2147483647
    ) {
      setError("Enter a nonnegative whole counted quantity.");
      return;
    }
    setLines([...lines, { variant: selected, counted: n }]);
    setSelected(null);
    setCounted("0");
    setError("");
  }
  return (
    <FocusModal
      open={open}
      onOpenChange={(v) => {
        if (!create.isPending) onOpenChange(v);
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
              variant="secondary"
              disabled={create.isPending}
              onClick={() => onOpenChange(false)}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              isLoading={create.isPending}
              disabled={!lines.length}
            >
              Save count
            </Button>
          </FocusModal.Header>
          <FocusModal.Body className="overflow-y-auto">
            <div className="mx-auto flex w-full max-w-xl flex-col gap-y-6 px-6 py-12">
              <FocusModal.Title asChild>
                <Heading>Count stock</Heading>
              </FocusModal.Title>
              <FocusModal.Description asChild>
                <Text>
                  {store.company.name} · {store.name}
                </Text>
              </FocusModal.Description>
              <Text>
                The audit date and expected stock are recorded by the server
                when you save. This counts current Inventory, not historical
                stock. Sales periods include their entire UTC calendar days; the
                count day becomes a cutoff after validation.
              </Text>
              <div className="space-y-2">
                <Label htmlFor="count-search">Search variants</Label>
                <Input
                  id="count-search"
                  value={search}
                  placeholder="Product, variant or SKU"
                  disabled={create.isPending}
                  onChange={(e) => setSearch(e.target.value)}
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
                        className="w-full justify-start"
                        variant={
                          selected?.id === v.id ? "secondary" : "transparent"
                        }
                        type="button"
                        key={v.id}
                        disabled={create.isPending}
                        onClick={() => setSelected(v)}
                      >
                        {v.product.title} / {v.title} · Expected:{" "}
                        {v.expected_quantity}
                      </Button>
                    ))}
                  {variants.data && !variants.data.variants.length && (
                    <Text>No matching variants at this store.</Text>
                  )}
                </div>
              </div>
              {selected && (
                <>
                  <div className="space-y-2">
                    <Label htmlFor="count-expected">Expected (read only)</Label>
                    <Input
                      id="count-expected"
                      readOnly
                      value={selected.expected_quantity}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="count-counted">Counted</Label>
                    <Input
                      id="count-counted"
                      type="number"
                      min={0}
                      max={2147483647}
                      step={1}
                      value={counted}
                      disabled={create.isPending}
                      onChange={(e) => setCounted(e.target.value)}
                    />
                  </div>
                  <Button
                    type="button"
                    variant="secondary"
                    disabled={create.isPending}
                    onClick={add}
                  >
                    Add line
                  </Button>
                </>
              )}
              {lines.map((l, i) => (
                <div
                  className="flex flex-wrap items-center justify-between gap-4"
                  key={l.variant.id}
                >
                  <Text>
                    {l.variant.product.title} / {l.variant.title} · Expected{" "}
                    {l.variant.expected_quantity} · Counted {l.counted}
                  </Text>
                  <Button
                    type="button"
                    variant="transparent"
                    disabled={create.isPending}
                    onClick={() => setLines(lines.filter((_, j) => i !== j))}
                  >
                    Remove
                  </Button>
                </div>
              ))}
              <Text size="small">
                Expected values shown here are previews. The saved snapshot uses
                native Inventory at save time. If Inventory changes afterward,
                validation asks you to create a new count.
              </Text>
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

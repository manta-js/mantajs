import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Button, FocusModal, Heading, Input, Label, Text } from "@medusajs/ui";
import { useNavigate } from "react-router-dom";
import { sdk, type Store } from "../lib/sdk";
import type { UnsoldReturn } from "../lib/returns";
import { LoadState } from "./states";
type Variant = {
  id: string;
  title: string;
  sku: string | null;
  product: { title: string };
  available_quantity: number;
};
export function CreateReturn({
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
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<Variant | null>(null);
  const [quantity, setQuantity] = useState("1");
  const [lines, setLines] = useState<{ variant: Variant; quantity: number }[]>(
    [],
  );
  const [key] = useState(() => crypto.randomUUID());
  const [error, setError] = useState("");
  const variants = useQuery({
    queryKey: ["consignment", "return-variants", store.id, search],
    queryFn: () =>
      sdk.client.fetch<{ variants: Variant[] }>(
        `/admin/consignment/variants?return_store_id=${store.id}&q=${encodeURIComponent(search)}`,
      ),
    enabled: open,
  });
  const create = useMutation({
    mutationFn: () =>
      sdk.client.fetch<{ return: UnsoldReturn }>("/admin/consignment/returns", {
        method: "POST",
        body: {
          stock_location_id: store.id,
          operation_key: key,
          lines: lines.map((l) => ({
            variant_id: l.variant.id,
            quantity: l.quantity,
          })),
        },
      }),
    onSuccess: async ({ return: record }) => {
      await client.invalidateQueries({
        queryKey: ["consignment", "operations", store.id],
      });
      onOpenChange(false);
      navigate(`/consignment/operations/${record.id}`);
    },
  });
  function addLine() {
    const n = Number(quantity);
    if (
      !selected ||
      !Number.isSafeInteger(n) ||
      n <= 0 ||
      n > 2147483647 ||
      n > selected.available_quantity
    ) {
      setError(
        "Choose a variant and enter a positive whole quantity within available store stock.",
      );
      return;
    }
    if (lines.some((l) => l.variant.id === selected.id)) {
      setError("This variant is already in the return.");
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
              Save return
            </Button>
          </FocusModal.Header>
          <FocusModal.Body className="overflow-y-auto">
            <div className="mx-auto flex w-full max-w-xl flex-col gap-y-6 px-6 py-12">
              <FocusModal.Title asChild>
                <Heading>Return items</Heading>
              </FocusModal.Title>
              <FocusModal.Description asChild>
                <Text>
                  {store.company.name} · {store.name}
                </Text>
              </FocusModal.Description>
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
                        {v.sku ? ` · ${v.sku}` : ""} · Available:{" "}
                        {v.available_quantity}
                      </Button>
                    ))}
                  {variants.data && !variants.data.variants.length && (
                    <Text size="small">No matching variants.</Text>
                  )}
                </div>
                {selected && (
                  <Text size="small">
                    Selected: {selected.product.title} / {selected.title} ·
                    Available: {selected.available_quantity}
                  </Text>
                )}
              </div>
              <div className="space-y-2">
                <Label htmlFor="return-quantity">Quantity</Label>
                <Input
                  id="return-quantity"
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

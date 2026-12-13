import { useEffect, useState } from "react";
import { Button, Input, Label, Table, Text, Badge } from "@medusajs/ui";
type Kind = "product" | "group" | "company";
const endpoints = {
  product: "/admin/products",
  group: "/admin/b2b/company-groups",
  company: "/admin/b2b/companies",
};
const collections = {
  product: "products",
  group: "company_groups",
  company: "companies",
};
/** Search native resources instead of asking merchants to transcribe identifiers. */
export default function EntityPicker({
  kind,
  selected,
  onChange,
  disabled = false,
  single = false,
}: {
  kind: Kind;
  selected: string[];
  onChange: (ids: string[]) => void;
  disabled?: boolean;
  single?: boolean;
}) {
  const [query, setQuery] = useState(""),
    [offset, setOffset] = useState(0),
    [rows, setRows] = useState<
      Array<{ id: string; name?: string; title?: string }>
    >([]),
    [count, setCount] = useState(0),
    [loading, setLoading] = useState(false),
    [error, setError] = useState("");
  useEffect(() => {
    if (disabled) return;
    const abort = new AbortController();
    setLoading(true);
    setError("");
    const params = new URLSearchParams({
      q: query,
      limit: "5",
      offset: String(offset),
    });
    fetch(`${endpoints[kind]}?${params}`, {
      credentials: "include",
      signal: abort.signal,
    })
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok) throw new Error(data.message ?? "Unable to load records");
        return data;
      })
      .then((data) => {
        if (!abort.signal.aborted) {
          setRows(data[collections[kind]]);
          setCount(data.count);
        }
      })
      .catch((e) => {
        if (!abort.signal.aborted) setError(e.message);
      })
      .finally(() => {
        if (!abort.signal.aborted) setLoading(false);
      });
    return () => abort.abort();
  }, [kind, query, offset, disabled]);
  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor={`pick-${kind}`}>
        {kind === "product"
          ? "Product"
          : kind === "group"
            ? "Company groups"
            : "Companies"}
      </Label>
      <div className="flex gap-2 flex-wrap">
        {selected.map((id) => (
          <Badge key={id}>
            {id}
            {!disabled && (
              <button
                type="button"
                aria-label={`Remove ${id}`}
                className="ml-2"
                onClick={() => onChange(selected.filter((v) => v !== id))}
              >
                ×
              </button>
            )}
          </Badge>
        ))}
      </div>
      {!disabled && (
        <>
          <Input
            id={`pick-${kind}`}
            placeholder={`Search ${kind === "company" ? "companies" : `${kind}s`}`}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setOffset(0);
            }}
          />
          {error && (
            <Text role="alert" className="text-ui-fg-error">
              {error}
            </Text>
          )}
          {loading ? (
            <Text>Loading…</Text>
          ) : (
            <>
              <Table>
                <Table.Body>
                  {rows.map((row) => (
                    <Table.Row key={row.id}>
                      <Table.Cell>
                        {row.title ?? row.name ?? row.id}
                        <Text size="small" className="text-ui-fg-subtle">
                          {row.id}
                        </Text>
                      </Table.Cell>
                      <Table.Cell>
                        <Button
                          type="button"
                          size="small"
                          variant="secondary"
                          onClick={() =>
                            onChange(
                              selected.includes(row.id)
                                ? selected.filter((v) => v !== row.id)
                                : single
                                  ? [row.id]
                                  : [...selected, row.id],
                            )
                          }
                        >
                          {selected.includes(row.id) ? "Remove" : "Select"}
                        </Button>
                      </Table.Cell>
                    </Table.Row>
                  ))}
                </Table.Body>
              </Table>
              {!rows.length && <Text>No matching records.</Text>}
            </>
          )}
          <div className="flex justify-end gap-2">
            <Button
                          type="button"
              size="small"
              variant="secondary"
              disabled={loading || offset === 0}
              onClick={() => setOffset((n) => Math.max(0, n - 5))}
            >
              Previous
            </Button>
            <Button
                          type="button"
              size="small"
              variant="secondary"
              disabled={loading || offset + 5 >= count}
              onClick={() => setOffset((n) => n + 5)}
            >
              Next
            </Button>
          </div>
        </>
      )}
    </div>
  );
}

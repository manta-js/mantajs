import { useState } from "react";
import { Badge, Button, Input, Label, Skeleton, Text } from "@medusajs/ui";
import { ErrorState } from "./table";
import { query, Row, useResource } from "../lib/api";

export function ResourcePicker({
  path,
  collection,
  label,
  selected,
  onChange,
  multiple = false,
  disabled = false,
  enableSearch = true,
  display = (row: Row) => row.name || row.title || row.email,
}: {
  path: string;
  collection: string;
  label: string;
  selected: Row[];
  onChange: (rows: Row[]) => void;
  multiple?: boolean;
  disabled?: boolean;
  enableSearch?: boolean;
  display?: (row: Row) => string;
}) {
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(0);
  const resource = useResource(
    `${path}${path.includes("?") ? "&" : "?"}${query({ limit: 10, offset: page * 10, q: search })}`,
  );
  const rows = (resource.data?.[collection] || []) as Row[];
  const count = Number(resource.data?.count || 0);
  return (
    <fieldset disabled={disabled} className="flex min-w-0 flex-col gap-y-3">
      <Label>{label}</Label>
      {selected.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {selected.map((row) => (
            <Badge key={row.id} size="small">
              {display(row)}
              <button
                type="button"
                className="ml-2 rounded focus-visible:shadow-borders-focus"
                aria-label={`Remove ${display(row)}`}
                onClick={() =>
                  onChange(selected.filter((item) => item.id !== row.id))
                }
              >
                ×
              </button>
            </Badge>
          ))}
        </div>
      )}
      {enableSearch && (
        <Input
          aria-label={`Search ${label.toLowerCase()}`}
          placeholder={`Search ${label.toLowerCase()}`}
          value={search}
          onChange={(event) => {
            setSearch(event.target.value);
            setPage(0);
          }}
          type="search"
        />
      )}
      {resource.error ? (
        <ErrorState message={resource.error} retry={resource.refresh} />
      ) : resource.loading ? (
        <Skeleton className="h-24 w-full" />
      ) : (
        <div className="rounded-lg border border-ui-border-base">
          {rows.length ? (
            rows.map((row) => (
              <button
                key={row.id}
                type="button"
                aria-pressed={selected.some((item) => item.id === row.id)}
                className="flex w-full items-center justify-between gap-x-3 rounded-md px-3 py-2 text-left text-sm hover:bg-ui-bg-base-hover focus-visible:shadow-borders-focus disabled:opacity-50"
                onClick={() =>
                  onChange(
                    multiple
                      ? selected.some((item) => item.id === row.id)
                        ? selected.filter((item) => item.id !== row.id)
                        : [...selected, row]
                      : [row],
                  )
                }
              >
                <span className="truncate">{display(row)}</span>
                {selected.some((item) => item.id === row.id) && (
                  <Text aria-hidden="true" size="small" className="text-ui-fg-subtle">
                    Selected
                  </Text>
                )}
              </button>
            ))
          ) : (
            <Text size="small" className="px-3 py-4 text-ui-fg-subtle">
              No {label.toLowerCase()} found.
            </Text>
          )}
        </div>
      )}
      <div className="flex items-center justify-between gap-3">
        <Text size="small" className="text-ui-fg-subtle">
          {count} results
        </Text>
        <div className="flex gap-2">
          <Button
            type="button"
            size="small"
            variant="secondary"
            disabled={disabled || page === 0}
            onClick={() => setPage((value) => value - 1)}
          >
            Previous
          </Button>
          <Button
            type="button"
            size="small"
            variant="secondary"
            disabled={disabled || (page + 1) * 10 >= count}
            onClick={() => setPage((value) => value + 1)}
          >
            Next
          </Button>
        </div>
      </div>
    </fieldset>
  );
}

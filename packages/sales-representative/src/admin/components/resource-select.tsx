import { useState } from "react";
import { Button, Input, Select, Text } from "@medusajs/ui";
import { personName, type Row, useResource } from "../lib/api";
/** Search and page server-side instead of truncating an assignment picker to its first page. */
export function ResourceSelect({
  path,
  collection,
  label,
  value,
  onChange,
  user = false,
}: {
  path: string;
  collection: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  user?: boolean;
}) {
  const [search, setSearch] = useState("");
  const [offset, setOffset] = useState(0);
  const resource = useResource(
    `${path}${path.includes("?") ? "&" : "?"}limit=20&offset=${offset}&q=${encodeURIComponent(search)}`,
  );
  const rows: Row[] = resource.data?.[collection] || [];
  return (
    <div className="flex w-72 flex-col gap-2">
      <Input
        aria-label={`Search ${label.toLowerCase()}`}
        placeholder={`Search ${label.toLowerCase()}`}
        value={search}
        onChange={(event) => {
          setSearch(event.target.value);
          setOffset(0);
          onChange("");
        }}
      />
      <Select value={value} onValueChange={onChange}>
        <Select.Trigger aria-label={label} disabled={resource.loading}>
          <Select.Value
            placeholder={
              resource.loading
                ? "Loading options"
                : `Select ${label.toLowerCase()}`
            }
          />
        </Select.Trigger>
        <Select.Content>
          {rows.map((row) => (
            <Select.Item key={row.id} value={row.id}>
              {user ? personName(row) : row.name}
            </Select.Item>
          ))}
        </Select.Content>
      </Select>
      {resource.error ? (
        <Text size="small" className="text-ui-fg-error" role="alert">
          {resource.error}
        </Text>
      ) : (
        <div className="flex items-center justify-between gap-2">
          <Text size="small" className="text-ui-fg-subtle">
            {resource.data?.count ?? rows.length} available
          </Text>
          <div className="flex gap-2">
            <Button
              size="small"
              variant="transparent"
              aria-label={`Previous ${label.toLowerCase()} options`}
              disabled={offset === 0 || resource.loading}
              onClick={() => {
                setOffset(Math.max(0, offset - 20));
                onChange("");
              }}
            >
              Previous
            </Button>
            <Button
              size="small"
              variant="transparent"
              aria-label={`Next ${label.toLowerCase()} options`}
              disabled={
                resource.loading ||
                offset + 20 >= (resource.data?.count ?? rows.length)
              }
              onClick={() => {
                setOffset(offset + 20);
                onChange("");
              }}
            >
              Next
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

import type {} from "../../types/rbac";
import { Button, DropdownMenu } from "@medusajs/ui";
import type { DataTableFilter, DataTableRowData, UseDataTableReturn } from "@medusajs/ui";

/** The public UI4 table contract; the caller retains filtering and URL state. */
export type NativeTableFilterMenuInstance = Pick<
  UseDataTableReturn<DataTableRowData>,
  "getFiltering" | "getFilters" | "addFilter" | "showSkeleton"
>;

export type NativeTableFilterMenuProps = {
  instance: NativeTableFilterMenuInstance;
  /** Translated by the calling plugin's own namespace. */
  label: string;
  /** Keep dependent filter metadata registered while disabling unavailable choices. */
  disabledFilterIds?: readonly string[];
};

// Match UI4 FilterMenu defaults so its existing filter editors remain untouched.
function initialValue(type: DataTableFilter["type"]) {
  if (type === "select" || type === "multiselect") return [];
  if (type === "string") return "";
  return null;
}

/** Native Medusa primitives with the visible Orders-style Add filter trigger. */
export function NativeTableFilterMenu({ instance, label, disabledFilterIds = [] }: NativeTableFilterMenuProps) {
  const applied = Object.keys(instance.getFiltering());
  const available = instance.getFilters().filter(filter => !applied.includes(filter.id));
  const disabled = instance.showSkeleton || available.every(filter => disabledFilterIds.includes(filter.id));

  return <DropdownMenu>
    <DropdownMenu.Trigger asChild disabled={disabled}>
      <Button size="small" variant="secondary" aria-busy={instance.showSkeleton || undefined}>
        {label}
      </Button>
    </DropdownMenu.Trigger>
    <DropdownMenu.Content side="bottom" align="start" className="overflow-y-auto">
      {available.map(filter => <DropdownMenu.Item key={filter.id} disabled={disabledFilterIds.includes(filter.id)} onClick={event => {
        event.stopPropagation();
        instance.addFilter({ id: filter.id, value: initialValue(filter.type) });
      }}>{filter.label}</DropdownMenu.Item>)}
    </DropdownMenu.Content>
  </DropdownMenu>;
}

# Shared Admin table filter menu

Core owns the shared Admin components and B2B pages. The optional Manta Dashboard organizes navigation. An extension can use `NativeTableFilterMenu` from `@mantajs/core/admin-filter-menu` to display the same **Add filter** button pattern as native Orders while retaining its Medusa UI4 table and filter editors.

This is an Admin-only TSX entry for the Medusa Admin bundler. It uses the installed Medusa UI peer dependency; it does not initialize a second table or fetch records.

```tsx
import {
  NativeTableFilterMenu,
  type NativeTableFilterMenuInstance,
} from "@mantajs/core/admin-filter-menu";

export function FilterButton({ table, addFilterLabel }: {
  table: NativeTableFilterMenuInstance;
  addFilterLabel: string;
}) {
  return <NativeTableFilterMenu instance={table} label={addFilterLabel} />;
}
```

Pass the existing `useDataTable` instance and a label translated by the calling extension. Render the menu inside that table's toolbar. Use the filter bar supplied by `DataTable.Toolbar`, alongside the existing search, sorting and pagination controls.

The public instance contract uses `getFiltering`, `getFilters`, `addFilter` and `showSkeleton`. Already applied filters are omitted from the menu. The button is disabled while loading or when no selectable filters remain. A new filter receives the native UI4 initial value: an empty array for select and multiselect, an empty string for string, and null for the other filter types. Existing custom filter editors, including asynchronous Company and Buyer pickers, continue to use their current state.

For dependent filters, keep their definitions registered and pass their IDs through the optional `disabledFilterIds` prop while their prerequisite is absent. For example, Approvals keeps Buyer metadata registered and disables the Buyer menu item until Company is selected. This lets the native filter bar finish clearing its chips without losing their metadata. The calling page also clears the Buyer value when Company changes or is removed.

The calling extension remains responsible for translating labels, resetting pagination when filters change, clearing dependent values such as Buyer when Company changes, and enforcing the selected criteria in its backend queries. The menu grants no permissions and performs no business operation.

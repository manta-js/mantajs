import { useState } from "react";
import { createRoot } from "react-dom/client";
import { Button, DataTable, TooltipProvider, useDataTable } from "@medusajs/ui";
import type { DataTableFilter, DataTableFilteringState } from "@medusajs/ui";
import { NativeTableFilterMenu } from "@mantajs/core/admin-filter-menu";

const filters = [
  { id: "selection", label: "Selection", type: "select", options: [{ label: "One", value: "one" }] },
  { id: "tags", label: "Tags", type: "multiselect", options: [{ label: "One", value: "one" }] },
  { id: "name", label: "Name", type: "string" },
  { id: "amount", label: "Amount", type: "number" },
  { id: "date", label: "Date", type: "date", options: [] },
  { id: "scope", label: "Scope", type: "radio", options: [{ label: "Company", value: "company" }] },
  { id: "company", label: "Company", type: "custom", render: ({ value, onChange }) => <Button onClick={() => onChange("company_selected")}>{typeof value === "string" && value || "Choose company"}</Button> },
] satisfies DataTableFilter[];

function App() {
  const loading = new URLSearchParams(location.search).has("loading");
  const all = new URLSearchParams(location.search).has("all");
  const blocked = new URLSearchParams(location.search).has("blocked");
  const [state, setState] = useState<DataTableFilteringState>(all && !blocked ? { company: "company_selected" } : {});
  const table = useDataTable<{ id: string }>({
    data: loading ? [] : [{ id: "row_native" }],
    columns: [{ accessorKey: "id", header: "Reference" }],
    getRowId: row => row.id,
    rowCount: 1,
    filters: all ? filters.filter(filter => filter.id === "company") : filters,
    isLoading: loading,
    filtering: { state, onFilteringChange: setState },
  });
  return <TooltipProvider><DataTable instance={table}><DataTable.Toolbar><NativeTableFilterMenu instance={table} label="Add filter" disabledFilterIds={blocked ? (all ? ["company"] : ["name"]) : []} /></DataTable.Toolbar><DataTable.Table /></DataTable><output data-testid="applied-filters">{JSON.stringify(state)}</output></TooltipProvider>;
}
const root = document.getElementById("root");
if (!root) throw new Error("Missing test fixture root");
createRoot(root).render(<App />);

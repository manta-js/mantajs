import { Combobox } from "@medusajs/dashboard/components";
import { label, useListsLocale } from "../i18n";
import { useOwnerDirectory, type OwnerOption } from "../lib/use-owner-directory";
import { ErrorState } from "./error-state";
export type { OwnerOption } from "../lib/use-owner-directory";

export function OwnerFilter({ scope, value, onChange, onSelected }: { scope: "company" | "personal"; value: unknown; onChange: (value: string | null) => void; onSelected: (option: OwnerOption) => void }) {
  useListsLocale();
  const directory = useOwnerDirectory({ scope, value, onSelected });
  const selected = typeof value === "string" ? value : "";
  return <div className="w-80 p-3"><Combobox aria-label={label(scope === "company" ? "Company" : "Customer")} value={selected} options={directory.options} placeholder={selected ? undefined : label(scope === "company" ? "Search companies…" : "Search customers…")} searchValue={directory.search} onSearchValueChange={directory.setSearch} isFetchingNextPage={directory.loading} fetchNextPage={directory.fetchNextPage} onChange={next => {
    directory.remember(next); onChange(next || null);
  }} /><ErrorState error={directory.error} retry={directory.refresh} /></div>;
}

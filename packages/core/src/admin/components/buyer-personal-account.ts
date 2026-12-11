import { useQuery } from "@tanstack/react-query";
import { api } from "../lib/api";
/** The Buyer's native Customer account is personal commerce information only. */
export function useBuyerPersonalAccount() {
  const { data } = useQuery({ queryKey: ["core-commerce-settings"], queryFn: () => api<{ commerce?: { mode?: string } }>("/admin/b2b/settings/commerce") });
  return data?.commerce?.mode === "mixed";
}

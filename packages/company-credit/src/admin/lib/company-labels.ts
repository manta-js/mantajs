import { creditLabel } from "../i18n";
import { useEffect, useState } from "react";
import { creditApi } from "./client";
/** Names are fetched through the caller's existing Company permissions. Never
 * infer names from IDs or keep them in a cross-session global cache. */
export function useCompanyLabels(ids: string[]) {
  const key = [...new Set(ids)].sort().join(",");
  const [result, setResult] = useState<{ key: string; names: Record<string, string> }>({ key: "", names: {} });
  useEffect(() => {
    let live = true;
    if (!key) { setResult({ key, names: {} }); return; }
    void Promise.all(key.split(",").map(async id => {
      try { const data = await creditApi<{ company: { name?: string } }>(`/admin/b2b/companies/${encodeURIComponent(id)}`); return [id, data.company?.name?.trim() || ""] as const; }
      catch { return [id, ""] as const; }
    })).then(entries => { if (live) setResult({ key, names: Object.fromEntries(entries) }); });
    return () => { live = false; };
  }, [key]);
  return result.key === key ? Object.fromEntries(Object.entries(result.names).map(([id, name]) => [id, name || creditLabel("Company unavailable")])) : {};
}

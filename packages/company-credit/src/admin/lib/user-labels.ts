import { useEffect, useState } from "react";
import { creditApi } from "./client";
/** Resolve only the page's unique actors through existing native User access.
 * Names remain local to this mounted view and never substitute an ID or email. */
export function useUserLabels(ids: string[]) {
  const key = [...new Set(ids)].sort().join(",");
  const [result, setResult] = useState<{ key: string; names: Record<string, string> }>({ key: "", names: {} });
  useEffect(() => {
    let live = true;
    if (!key) { setResult({ key, names: {} }); return; }
    void Promise.all(key.split(",").map(async id => {
      try {
        const { user } = await creditApi<{ user: { first_name?: string; last_name?: string } }>(`/admin/users/${encodeURIComponent(id)}`);
        return [id, [user.first_name, user.last_name].filter(Boolean).join(" ").trim()] as const;
      } catch { return [id, ""] as const; }
    })).then(entries => { if (live) setResult({ key, names: Object.fromEntries(entries) }); });
    return () => { live = false; };
  }, [key]);
  return result.key === key ? result.names : {};
}

import { useEffect, useState } from "react";
import { resourceLabel, resourceNames, resourcePath, resourceRecord, type ResourceKind } from "./resource-label";

/** Resolve the native resource through its existing merchant permission guard. */
export default function ResourceName({ kind, id, productId }: { kind: ResourceKind; id: string; productId?: string }) {
  const [label, setLabel] = useState<string | null>(null);
  const [unavailable, setUnavailable] = useState(false);
  useEffect(() => {
    const abort = new AbortController();
    setLabel(null);
    setUnavailable(false);
    const path = resourcePath(kind, id, productId);
    if (!path) { setUnavailable(true); return; }
    fetch(path, { credentials: "include", signal: abort.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error("Unavailable target");
        const row = resourceRecord(kind, id, await response.json());
        if (!row) throw new Error("Unavailable target");
        if (!abort.signal.aborted) setLabel(resourceLabel(kind, row));
      })
      .catch(() => { if (!abort.signal.aborted) setUnavailable(true); });
    return () => abort.abort();
  }, [kind, id, productId]);
  return <span title={id}>{label ?? (unavailable ? `${resourceNames[kind]} unavailable` : `Loading ${resourceNames[kind].toLowerCase()}…`)}</span>;
}

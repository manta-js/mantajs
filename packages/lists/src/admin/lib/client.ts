import { useCallback, useEffect, useState } from "react";
import SDK from "@medusajs/js-sdk";

declare const __BACKEND_URL__: string | undefined;
declare const __AUTH_TYPE__: "session" | "jwt" | undefined;
declare const __JWT_TOKEN_STORAGE_KEY__: string | undefined;
const sdk = new SDK({
  baseUrl: typeof __BACKEND_URL__ === "string" ? __BACKEND_URL__ : "/",
  auth: {
    type: typeof __AUTH_TYPE__ === "string" ? __AUTH_TYPE__ : "session",
    jwtTokenStorageKey: typeof __JWT_TOKEN_STORAGE_KEY__ === "string" ? __JWT_TOKEN_STORAGE_KEY__ : undefined,
  },
});
export const api = <T>(path: string, method = "GET", body?: unknown) => sdk.client.fetch<T>(path, { method, ...(body ? { body } : {}) });
export const message = (error: unknown) => error instanceof Error ? error.message : String(error);
export function useResource<T>(path: string | null) {
  const [result, setResult] = useState<{ path: string; data: T }>();
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [revision, setRevision] = useState(0);
  const refresh = useCallback(() => setRevision(value => value + 1), []);
  useEffect(() => {
    let live = true;
    if (!path) { setLoading(false); return; }
    setLoading(true); setError("");
    api<T>(path).then(value => { if (live) setResult({ path, data: value }); }).catch(error => { if (live) setError(message(error)); }).finally(() => { if (live) setLoading(false); });
    return () => { live = false; };
  }, [path, revision]);
  return { data: result?.path === path ? result.data : undefined, error, loading, refresh, setData: (data: T) => { if (path) setResult({ path, data }); } };
}
export type Variant = { id: string; title: string; sku: string | null; product: { id: string; title: string; thumbnail: string | null } | null };
export type ListItem = { id: string; variant_id: string; quantity: number; variant: Variant | null };
export type SavedList = { id: string; title: string; scope: "personal" | "company" | "template"; customer_id: string | null; company_id: string | null; owner_label?: string; published: boolean; created_at: string; updated_at: string; items: ListItem[] };
export type Settings = { enabled: boolean; personal_enabled: boolean; company_enabled: boolean; templates_enabled: boolean };

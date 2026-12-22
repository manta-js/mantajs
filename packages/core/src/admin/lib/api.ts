import { getI18n } from "react-i18next";
import { useCallback, useEffect, useState } from "react";

export type Row = Record<string, any> & { id: string };
export async function api<T = Record<string, any>>(
  path: string,
  method = "GET",
  body?: unknown,
): Promise<T> {
  const sdk = (window as any).__sdk;
  if (sdk?.client?.fetch) {
    if (method === "DELETE") {
      await sdk.client.fetch(path, {
        method,
        headers: { accept: "text/plain" },
      });
      return {} as T;
    }
    return sdk.client.fetch(path, { method, ...(body ? { body } : {}) });
  }
  const response = await fetch(path, {
    method,
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const data = response.status === 204 ? {} : await response.json();
  if (!response.ok)
    throw Object.assign(
      new Error(data.message || `Request failed (${response.status})`),
      { status: response.status },
    );
  return data as T;
}
export function useResource<T = Record<string, any>>(
  path: string | null,
  refreshKey = 0,
) {
  const [result, setResult] = useState<{ path: string; value: T } | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [revision, setRevision] = useState(0);
  const refresh = useCallback(() => setRevision((value) => value + 1), []);
  useEffect(() => {
    let current = true;
    if (!path) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError("");
    api<T>(path)
      .then((value) => {
        if (current) setResult({ path, value });
      })
      .catch((value) => {
        if (current) setError(value.message);
      })
      .finally(() => {
        if (current) setLoading(false);
      });
    return () => {
      current = false;
    };
  }, [path, revision, refreshKey]);
  return {
    data: result?.path === path ? result.value : null,
    error,
    loading,
    refresh,
  };
}
export function query(params: Record<string, unknown>) {
  const values = new URLSearchParams();
  for (const [key, value] of Object.entries(params))
    if (value !== undefined && value !== null && value !== "")
      values.set(key, String(value));
  return values.toString();
}
export const formattingLocale = () => {
  try { return Intl.getCanonicalLocales(getI18n()?.language || "en")[0] || "en"; }
  catch { return "en"; }
};
export const date = (value?: string | Date) =>
  value
    ? new Intl.DateTimeFormat(formattingLocale(), {
        month: "short",
        day: "numeric",
        year: "numeric",
      }).format(new Date(value))
    : "—";
export const personName = (person?: Row) =>
  [person?.first_name, person?.last_name].filter(Boolean).join(" ") ||
  person?.email ||
  "—";

export const money = (value: unknown, currency = "eur") =>
  typeof value === "number"
    ? new Intl.NumberFormat(formattingLocale(), { style: "currency", currency }).format(value)
    : "—";

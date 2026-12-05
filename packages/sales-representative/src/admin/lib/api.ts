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
  return data;
}
export function useResource<T = Record<string, any>>(path: string | null) {
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [version, setVersion] = useState(0);
  const refresh = useCallback(() => setVersion((n) => n + 1), []);
  useEffect(() => {
    let current = true;
    setLoading(true);
    setData(null);
    setError("");
    if (!path) {
      setLoading(false);
      return;
    }
    api<T>(path)
      .then((value) => current && setData(value))
      .catch((cause) => current && setError(cause.message))
      .finally(() => current && setLoading(false));
    return () => {
      current = false;
    };
  }, [path, version]);
  return { data, loading, error, refresh };
}
export const personName = (person: Record<string, any> = {}) =>
  person.name ||
  [person.first_name, person.last_name].filter(Boolean).join(" ") ||
  person.email ||
  person.user_id ||
  person.id;
export const money = (value: unknown, currency = "eur") => {
  // Intl accepts exact decimal strings; converting them to Number first loses cents.
  const format = new Intl.NumberFormat("en", { style: "currency", currency })
    .format as (amount: string | number | bigint) => string;
  return format(
    typeof value === "number" || typeof value === "bigint"
      ? value
      : String(value ?? "0"),
  );
};

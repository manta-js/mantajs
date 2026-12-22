import { useCallback, useEffect, useState } from "react";
import { getI18n } from "react-i18next";
import { proposalError } from "./proposal-error";
import { fetchAdminResponse } from "./client";
export type Row = Record<string, any> & { id: string };
export async function api<T = Record<string, any>>(
  path: string,
  method = "GET",
  body?: unknown,
  headers?: Record<string, string>,
): Promise<T> {
  const response = await fetchAdminResponse(path, {
    method,
    credentials: "include",
    headers: { "Content-Type": "application/json", ...headers },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  let data: any = {};
  if (response.status !== 204) {
    try {
      data = await response.json();
    } catch {
      // A missing optional route can return Express HTML. Keep its HTTP status
      // so callers can distinguish absence from authentication/server failures.
      throw Object.assign(
        new Error(
          response.ok
            ? `${proposalError("invalidResponse")} (${response.status})`
            : `${proposalError("requestFailed")} (${response.status})`,
        ),
        { status: response.status },
      );
    }
  }
  if (!response.ok)
    throw Object.assign(
      new Error(
        typeof data?.message === "string" && data.message.trim()
          ? data.message
          : `${proposalError("requestFailed")} (${response.status})`,
      ),
      { status: response.status },
    );
  return data;
}
/** Native users are paginated; a follow-up must not silently hide later assignees. */
export async function loadAssignees(
  path: string,
): Promise<Record<string, any>> {
  if (!path.startsWith("/admin/users?")) return api(path);
  const users: Row[] = [];
  const seen = new Set<string>();
  for (let offset = 0; ; offset += 100) {
    const page = await api(`/admin/users?limit=100&offset=${offset}`);
    const rows: Row[] = page.users || [];
    for (const row of rows)
      if (!seen.has(row.id)) {
        seen.add(row.id);
        users.push(row);
      }
    if (
      rows.length < 100 ||
      (typeof page.count === "number" && offset + rows.length >= page.count)
    )
      break;
    if (users.length <= offset)
      throw new Error(
        proposalError("usersChanged"),
      );
  }
  return { users, count: users.length };
}
export function useResource(
  path: string | null,
  refreshKey = 0,
  loader: (path: string) => Promise<Record<string, any>> = api,
) {
  const [result, setResult] = useState<{
    path: string;
    value: Record<string, any>;
  } | null>(null);
  const [error, setError] = useState("");
  const [status, setStatus] = useState<number>();
  const [loading, setLoading] = useState(true);
  const [version, setVersion] = useState(0);
  const refresh = useCallback(() => setVersion((v) => v + 1), []);
  useEffect(() => {
    let current = true;
    if (!path) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError("");
    setStatus(undefined);
    loader(path)
      .then((value) => {
        if (current) setResult({ path, value });
      })
      .catch((e) => {
        if (current) {
          setError(e.message);
          setStatus(e.status);
        }
      })
      .finally(() => {
        if (current) setLoading(false);
      });
    return () => {
      current = false;
    };
  }, [path, refreshKey, version, loader]);
  return {
    data: result?.path === path ? result.value : null,
    error,
    status,
    loading,
    refresh,
  };
}
export function query(params: Record<string, unknown>) {
  return new URLSearchParams(
    Object.entries(params)
      .filter(
        ([, value]) => value !== undefined && value !== null && value !== "",
      )
      .map(([key, value]) => [key, String(value)]),
  ).toString();
}
const formattingLocale = () => {
  try { return Intl.getCanonicalLocales(getI18n()?.language || "en")[0] || "en"; }
  catch { return "en"; }
};
export const date = (value?: string) =>
  value ? new Date(value).toLocaleString(formattingLocale()) : "—";
export const money = (value: unknown, currency = "eur") =>
  typeof value === "number"
    ? new Intl.NumberFormat(formattingLocale(), { style: "currency", currency }).format(value)
    : "—";
export const label = (value: unknown) =>
  String(value || "—").replaceAll("_", " ");

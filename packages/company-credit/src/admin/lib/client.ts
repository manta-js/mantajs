import { CreditRequestError } from "./request-status";
export { creditStatus } from "./request-status";
import { creditLocale } from "../i18n";
type SdkFetch = <T>(path: string, init: { method: string; body?: unknown }) => Promise<T>;
type AdminWindow = Window & { __sdk?: { client?: { fetch?: SdkFetch } } };

export async function creditApi<T>(path: string, method = "GET", body?: unknown): Promise<T> {
  const client = (window as AdminWindow).__sdk?.client;
  if (client?.fetch) return client.fetch<T>(path, { method, ...(body ? { body } : {}) });
  const response = await fetch(path, { method, credentials: "include", headers: { "Content-Type": "application/json" }, ...(body ? { body: JSON.stringify(body) } : {}) });
  const data: unknown = response.status === 204 ? {} : await response.json();
  if (!response.ok) {
    const message = typeof data === "object" && data !== null && "message" in data ? data.message : undefined;
    throw new CreditRequestError(typeof message === "string" && message ? message : `Request failed (${response.status})`, response.status);
  }
  return data as T;
}
export function money(value: unknown, currency: string) {
  return new Intl.NumberFormat(creditLocale(), { style: "currency", currency }).format(Number(value ?? 0));
}
export const errorMessage = (error: unknown) => (error instanceof Error ? error.message : String(error));

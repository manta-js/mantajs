export type Row = Record<string, any>;
export async function api(
  path: string,
  method = "GET",
  body?: Row,
): Promise<Row> {
  const response = await fetch(path, {
    method,
    credentials: "include",
    cache: "no-store",
    headers: { "Content-Type": "application/json" },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const data = response.status === 204 ? {} : await response.json();
  if (!response.ok)
    throw new Error(data.message || `HTTP error ${response.status}`);
  return data;
}
export async function download(
  path: string,
  filename: string,
  isCurrent = () => true,
) {
  const response = await fetch(path, {
    credentials: "include",
    cache: "no-store",
  });
  if (!response.ok) throw new Error("Unable to download proof of transfer");
  const blob = await response.blob();
  if (!isCurrent()) return;
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export function money(value: unknown, currency = "eur") {
  return typeof value === "number"
    ? new Intl.NumberFormat("en-GB", { style: "currency", currency }).format(
        value,
      )
    : "Unavailable";
}

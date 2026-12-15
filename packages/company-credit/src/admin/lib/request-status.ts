export class CreditRequestError extends Error {
  constructor(message: string, readonly status: number) { super(message); this.name = "CreditRequestError"; }
}
export function creditStatus(error: unknown): number | undefined {
  if (!error || typeof error !== "object") return undefined;
  const value = error as { status?: unknown; statusCode?: unknown };
  const status = value.status ?? value.statusCode;
  return typeof status === "number" && Number.isInteger(status) ? status : undefined;
}

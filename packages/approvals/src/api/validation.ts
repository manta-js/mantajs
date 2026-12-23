import type { AuthenticatedMedusaRequest } from "@medusajs/framework/http";
import { MedusaError } from "@medusajs/framework/utils";
export function invalid(message: string): never {
  throw new MedusaError(MedusaError.Types.INVALID_DATA, message);
}
export function identifier(v: unknown) {
  if (typeof v !== "string" || !/^[-a-zA-Z0-9_]{1,100}$/.test(v))
    invalid("Invalid identifier");
  return v;
}
export function page(req: AuthenticatedMedusaRequest) {
  const skip = Number(req.query.offset ?? 0),
    take = Number(req.query.limit ?? 20);
  if (
    !Number.isSafeInteger(skip) ||
    skip < 0 ||
    !Number.isSafeInteger(take) ||
    take < 1 ||
    take > 100
  )
    invalid("Invalid page");
  return { skip, take };
}

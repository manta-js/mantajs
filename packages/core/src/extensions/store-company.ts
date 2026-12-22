import { MedusaError } from "@medusajs/framework/utils";

/** Select a Company for one request. The caller must still check active Buyer
 * access, capabilities and resource ownership before doing any work. */
export function storeCompanyId(req: {
  headers?: Record<string, string | string[] | undefined>;
}): string {
  const id = req.headers?.["x-manta-company-id"];
  if (typeof id !== "string" || !/^[a-zA-Z0-9_-]+$/.test(id)) {
    throw new MedusaError(MedusaError.Types.INVALID_DATA, "A single X-Manta-Company-Id is required");
  }
  return id;
}

import type { MedusaRequest, MedusaResponse, MedusaNextFunction } from "@medusajs/framework/http";
import { MedusaError } from "@medusajs/framework/utils";
import { core, fail } from "./context";
import { readCommerceSettings } from "./commerce-settings";
import { normalizeStorePath } from "./policy";

/** Only these public GETs bypass the B2B customer-authentication middleware.
 * Keep static paths literal: encoded aliases must never expand an auth exception.
 * The native Store publishable-key middleware still applies.
 */
export function isPublicStoreBootstrap(req: Pick<MedusaRequest, "method" | "originalUrl">): boolean {
  return req.method === "GET" &&
    /^\/store\/b2b\/(?:admission-settings|starter-capabilities)\/?$/i.test(req.originalUrl.split("?")[0]);
}

/** An invitation may link an authenticated identity before its Customer exists. */
export function isInvitationIdentityClaim(req: Pick<MedusaRequest, "method" | "originalUrl">): boolean {
  return req.method === "POST" &&
    /^\/store\/b2b\/invitations\/claim\/?$/i.test(req.originalUrl.split("?")[0]);
}

function identityBootstrap(method: string, path: string): boolean {
  if (method === "POST" && /^\/store\/customers\/?$/i.test(path)) return true;
  if (["GET", "POST"].includes(method) && /^\/store\/customers\/me\/?$/i.test(path)) return true;
  if (["GET", "POST"].includes(method) && /^\/store\/customers\/me\/addresses\/?$/i.test(path)) return true;
  if (["GET", "POST", "DELETE"].includes(method) && /^\/store\/customers\/me\/addresses\/[a-z0-9_-]+\/?$/i.test(path)) return true;
  return method === "GET" && /^\/store\/(?:regions|currencies|locales)(?:\/[a-z0-9_-]+)?\/?$/i.test(path);
}

/** Store admission and purchase policy. Company handlers retain their own authorization. */
export async function guardStoreCommerceMode(
  req: MedusaRequest,
  res: MedusaResponse,
  next: MedusaNextFunction,
) {
  res.setHeader("Cache-Control", "private, no-store");
  // CORS preflight grants no commerce rights and remains handled by Medusa.
  if (req.method === "OPTIONS") return next();
  const { mode } = await readCommerceSettings(core(req.scope));
  if (mode === "mixed") return next();
  const rawPath = req.originalUrl.split("?")[0];
  const normalized = normalizeStorePath(req.originalUrl);
  if (/%(?:2f|5c)/i.test(rawPath) || normalized.split("/").some((part) => part === "." || part === ".." || part.includes("\\")))
    throw new MedusaError(MedusaError.Types.INVALID_DATA, "Invalid Store path");
  // Company controllers retain authentication, Buyer and resource checks.
  // Literal namespace matching cannot turn an encoded path into an exemption.
  if (/^\/store\/b2b(?:\/|$)/i.test(rawPath) || identityBootstrap(req.method, rawPath)) return next();
  fail("Use the company-scoped Store API in B2B-only mode");
}

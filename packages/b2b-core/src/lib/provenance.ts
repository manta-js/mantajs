import type {
  MedusaRequest,
  MedusaResponse,
  MedusaNextFunction,
} from "@medusajs/framework/http";
import type { MedusaContainer } from "@medusajs/framework/types";
import {
  ContainerRegistrationKeys,
  MedusaError,
} from "@medusajs/framework/utils";
import { normalizeStorePath } from "./policy";

/**
 * Core-owned provenance on native orders and drafts.
 *
 * Trusted Core workflows write the Company attribution through
 * `additional_data.b2b` and the `b2b_*` order metadata (context, placement,
 * extension provenance). Admin HTTP writes can edit any other metadata key, the
 * customer and the native fields, but never these keys: an Admin request cannot
 * attribute, detach or re-attribute an order to a Company.
 */
export const isProvenanceKey = (key: string) =>
  key === "b2b" || key.startsWith("b2b_");

const provenanceKeys = (value: unknown) =>
  value && typeof value === "object" && !Array.isArray(value)
    ? Object.keys(value).filter(isProvenanceKey)
    : [];

/** Key-order independent JSON, so an unchanged value round-trips. */
function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  if (value && typeof value === "object")
    return `{${Object.keys(value)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${canonical((value as any)[key])}`)
      .join(",")}}`;
  return JSON.stringify(value) ?? "undefined";
}

const rejected = (message: string) =>
  new MedusaError(MedusaError.Types.INVALID_DATA, message);

/**
 * Validates one write payload against the stored metadata. Unchanged managed
 * keys may be resent; omitted ones are carried over so a metadata replacement
 * cannot drop them. Returns the metadata to persist, or undefined if absent.
 */
export function protectProvenance(
  body: Record<string, any> | undefined,
  stored: Record<string, unknown> | null | undefined,
) {
  if (!body || typeof body !== "object") return undefined;
  if (provenanceKeys(body.additional_data).length)
    throw rejected("Company provenance is managed by the B2B API");
  if (!("metadata" in body) || body.metadata === undefined) return undefined;
  const metadata = body.metadata ?? {};
  const current = stored ?? {};
  for (const key of provenanceKeys(metadata))
    if (!(key in current) || canonical(metadata[key]) !== canonical(current[key]))
      throw rejected("Company provenance is managed by the B2B API");
  const kept = provenanceKeys(current).filter((key) => !(key in metadata));
  if (!kept.length) return body.metadata;
  return {
    ...metadata,
    ...Object.fromEntries(kept.map((key) => [key, current[key]])),
  };
}

const orderWrite =
  /^\/admin\/(?:b2b\/)?(?:orders|draft-orders)(?:\/([^/]+))?$/i;
export const orderProvenanceMatcher =
  /^\/admin\/(?:b2b\/)?(?:orders|draft-orders)(?:\/[^/]+)?\/?$/i;

async function storedMetadata(scope: MedusaContainer, id: string) {
  const { data } = await scope.resolve(ContainerRegistrationKeys.QUERY).graph({
    entity: "order",
    fields: ["id", "metadata"],
    filters: { id },
  });
  return (data[0]?.metadata ?? null) as Record<string, unknown> | null;
}

/**
 * Native and mirrored order/draft creation and update. Runs before the native
 * handler, so a rejected request writes nothing.
 */
export async function guardOrderProvenance(
  req: MedusaRequest,
  _res: MedusaResponse,
  next: MedusaNextFunction,
) {
  if (req.method !== "POST") return next();
  const match = normalizeStorePath(req.originalUrl).match(orderWrite);
  if (!match) return next();
  const id = match[1] && match[1].toLowerCase() !== "export" ? match[1] : undefined;
  const bodies = [req.body, req.validatedBody].filter(
    (body, index, all): body is Record<string, any> =>
      !!body && typeof body === "object" && all.indexOf(body) === index,
  );
  if (!bodies.length) return next();
  const stored =
    id && bodies.some((body) => body.metadata !== undefined)
      ? await storedMetadata(req.scope, id)
      : null;
  for (const body of bodies) {
    const metadata = protectProvenance(body, stored);
    if (metadata) body.metadata = metadata;
  }
  return next();
}

/**
 * Generic workflow runs: provenance is only written by the dedicated Core
 * workflows, never through a native workflow input.
 */
export function carriesProvenance(input: unknown): boolean {
  if (!input || typeof input !== "object") return false;
  return Object.entries(input).some(
    ([key, value]) =>
      ((key === "additional_data" || key === "metadata") &&
        provenanceKeys(value).length > 0) ||
      carriesProvenance(value),
  );
}

export function guardWorkflowProvenance(
  req: MedusaRequest,
  _res: MedusaResponse,
  next: MedusaNextFunction,
) {
  const body = (req.validatedBody ?? req.body ?? {}) as { input?: unknown };
  if (carriesProvenance(req.body) || carriesProvenance(body.input))
    throw rejected("Company provenance is managed by the B2B API");
  return next();
}

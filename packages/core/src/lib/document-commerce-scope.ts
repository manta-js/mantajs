import { raw } from "@medusajs/framework/mikro-orm/core";
import { MedusaError } from "@medusajs/framework/utils";
import type { MedusaContainer } from "@medusajs/framework/types";
import { companyOriginOrder } from "./order-segmentation";

export type DocumentCommerceSegment = "personal" | "company";

/** These are reserved server namespaces used by Core offers and Manta's
 * document facades. They classify commerce only; they grant no document access.
 * Order ownership resolves the durable attribution, never editable input/tags.
 */
export function documentJobScopeFilter(_scope: MedusaContainer, segment: DocumentCommerceSegment) {
  const predicate = raw(alias => {
    const direct = `(${alias}.owner_scope like 'company:%' or ${alias}.owner_scope like 'demo:company:%')`;
    const orderOwned = `${alias}.owner_scope like 'demo:order:%'`;
    const linkedOrder = (company: boolean) => `exists (select 1 from "order" document_scope_order
      where document_scope_order.id = substring(${alias}.owner_scope from 12)
        and document_scope_order.deleted_at is null
        and ${company ? "" : "not "}${companyOriginOrder("document_scope_order")})`;
    return segment === "company"
      ? `(${direct} or (${orderOwned} and ${linkedOrder(true)}))`
      : `(not ${direct} and (not (${orderOwned}) or ${linkedOrder(false)}))`;
  });
  return { [predicate.toString()]: [] };
}

/** Use the identical storage predicate for ID lookups and actions. The plugin
 * still enforces the caller's merchant/owner authorization independently.
 */
export async function assertDocumentJobScope(scope: MedusaContainer, jobId: string, segment: DocumentCommerceSegment) {
  const service = scope.resolve<{ listDocumentJobs(filters: unknown, config: unknown): Promise<unknown[]> }>("manta_documents");
  const rows = await service.listDocumentJobs({ id: jobId, ...documentJobScopeFilter(scope, segment) }, { select: ["id"], take: 1 });
  if (!rows.length) throw new MedusaError(MedusaError.Types.NOT_FOUND, "Document not found");
}

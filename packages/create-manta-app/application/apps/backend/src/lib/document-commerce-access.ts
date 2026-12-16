import type { MedusaContainer } from "@medusajs/framework/types";
import { documentJobScopeFilter, assertDocumentJobScope } from "@mantajs/core/lib/document-commerce-scope";

/** Optional host classification. Document authorization remains in Documents. */
export function createDocumentCommerceAccess(scope: MedusaContainer) {
  return {
    jobFilter: (segment: "personal" | "company") => documentJobScopeFilter(scope, segment),
    assertJobScope: ({ job, segment }: { job: { id: string }; segment: "personal" | "company" }) => assertDocumentJobScope(scope, job.id, segment),
  };
}

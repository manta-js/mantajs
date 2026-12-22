import { withPrivateDraftConversion } from "./lib/private-draft-conversion";
import { installDraftPaymentGuard } from "./lib/draft-payment-guard";
import type { LoaderOptions } from "@medusajs/framework/types";
import { MedusaError } from "@medusajs/framework/utils";
import { registerDraftOperationPolicy } from "@mantajs/core/lib/draft-operation-policy";
import { withPropositionLease, initializePropositionLeaseConnection } from "./lib/lease";
import { service } from "./lib/context";
import { assertPropositionTransferComplete } from "./lib/cart-transfer";
/** Recheck under the same adoption lease as launch. A native request which passed
 * middleware before publication cannot write its draft after adoption committed. */
export default function draftPolicy({
  container,
}: Pick<LoaderOptions, "container">) {
  if (container.hasRegistration("b2b_proposition_management")) initializePropositionLeaseConnection(container);
  installDraftPaymentGuard(container);
  registerDraftOperationPolicy(container, {
    id: "proposition-management",
    run: async (input, { container: scope }, next) => {
      if (input.method === "GET") return next();
      return withPropositionLease(
        scope,
        `draft:${input.order_id}`,
        async () => {
          const [p] = await service(scope).listPropositions(
            { draft_order_id: input.order_id },
            { take: 1 },
          );
          if (p) {
            if (
              p.stage !== "preparation" ||
              /\/convert-to-order\/?$/i.test(input.path) ||
              (input.method === "DELETE" &&
                !input.path.toLowerCase().includes("/edit"))
            )
              throw new MedusaError(
                MedusaError.Types.FORBIDDEN,
                "Manage this draft through its negotiation",
                "negotiation_draft_bound",
              );
            await assertPropositionTransferComplete(scope, p);
          } else {
            const [t] = await service(scope).listCartTransfers(
              { draft_order_id: input.order_id },
              { take: 1 },
            );
            if (t)
              throw new MedusaError(
                MedusaError.Types.FORBIDDEN,
                "This draft belongs to an unfinished cart transfer",
              );
            if (input.method === "POST" && /^\/admin\/b2b\/draft-orders\/[^/]+\/convert-to-order\/?$/i.test(input.path))
              return withPrivateDraftConversion(input.order_id, next);
          }
          return next();
        },
      );
    },
  });
}

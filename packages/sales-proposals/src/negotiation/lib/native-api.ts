import { attributedCompany } from "@mantajs/core/steps/company-resources";
import {
  assertGlobalAdminContext,
  requireGlobalAdminContext,
} from "@mantajs/core/lib/authorize-admin";
import { assertNegotiationOrigin } from "./features";
import type {
  AuthenticatedMedusaRequest,
  MedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http";
import { MedusaError } from "@medusajs/framework/utils";
import {
  companyDraftOrderMiddlewares,
  assertCompanyDraftSalesChannelMutable,
  requireCompanyDraft,
  getCompanyDraft,
  updateCompanyDraft,
} from "@mantajs/core/lib/drafts";
import { adminOrderRoutesMiddlewares } from "@medusajs/medusa/api/admin/orders/middlewares";
import * as detail from "@medusajs/medusa/api/admin/orders/[id]/route";
import * as preview from "@medusajs/medusa/api/admin/orders/[id]/preview/route";
import * as changes from "@medusajs/medusa/api/admin/orders/[id]/changes/route";
import * as shippingOptions from "@medusajs/medusa/api/admin/orders/[id]/shipping-options/route";
import * as edit from "@medusajs/medusa/api/admin/draft-orders/[id]/edit/route";
import * as requestEdit from "@medusajs/medusa/api/admin/draft-orders/[id]/edit/request/route";
import * as confirmEdit from "@medusajs/medusa/api/admin/draft-orders/[id]/edit/confirm/route";
import * as items from "@medusajs/medusa/api/admin/draft-orders/[id]/edit/items/route";
import * as item from "@medusajs/medusa/api/admin/draft-orders/[id]/edit/items/item/[item_id]/route";
import * as itemAction from "@medusajs/medusa/api/admin/draft-orders/[id]/edit/items/[action_id]/route";
import * as promotions from "@medusajs/medusa/api/admin/draft-orders/[id]/edit/promotions/route";
import * as shipping from "@medusajs/medusa/api/admin/draft-orders/[id]/edit/shipping-methods/route";
import * as shippingMethod from "@medusajs/medusa/api/admin/draft-orders/[id]/edit/shipping-methods/method/[method_id]/route";
import * as shippingAction from "@medusajs/medusa/api/admin/draft-orders/[id]/edit/shipping-methods/[action_id]/route";
import { service, b2b, query } from "./context";
import { protectProvenance } from "@mantajs/core/lib/provenance";
import { withPropositionLease, assertPropositionLease } from "./lease";
import { assertPropositionTransferComplete } from "./cart-transfer";
import { assertCommercialDraftMutable } from "./commercial-draft-guard";
import {
  assertNativeDraftIdentity,
  nativeEditRevision,
  nativeEditTransition,
} from "./native-edit-policy";

type Handler = (
  req: AuthenticatedMedusaRequest<any, any>,
  res: MedusaResponse<any>,
) => Promise<any>;
/** Only these native draft operations are available. Conversion and deletion stay
 * outside the editor: the negotiation confirmation is the only conversion entry. */
export const nativeNegotiationHandlers: Record<
  string,
  Partial<Record<string, Handler>>
> = {
  orders: { GET: detail.GET },
  "orders/preview": { GET: preview.GET },
  "orders/changes": { GET: changes.GET },
  "orders/shipping-options": { GET: shippingOptions.GET },
  "draft-orders": { GET: getCompanyDraft, POST: updateCompanyDraft },
  "draft-orders/edit": { POST: edit.POST, DELETE: edit.DELETE },
  "draft-orders/edit/request": { POST: requestEdit.POST },
  "draft-orders/edit/confirm": { POST: confirmEdit.POST },
  "draft-orders/edit/items": { POST: items.POST },
  "draft-orders/edit/items/item/:item_id": { POST: item.POST },
  "draft-orders/edit/items/:action_id": {
    POST: itemAction.POST,
    DELETE: itemAction.DELETE,
  },
  "draft-orders/edit/promotions": {
    POST: promotions.POST,
    DELETE: promotions.DELETE,
  },
  "draft-orders/edit/shipping-methods": { POST: shipping.POST },
  "draft-orders/edit/shipping-methods/method/:method_id": {
    POST: shippingMethod.POST,
    DELETE: shippingMethod.DELETE,
  },
  "draft-orders/edit/shipping-methods/:action_id": {
    POST: shippingAction.POST,
    DELETE: shippingAction.DELETE,
  },
};
export function nativeNegotiationOperation(operation: string): Handler {
  return async (req, res) => {
    assertGlobalAdminContext(req);
    const handler = nativeNegotiationHandlers[operation]?.[req.method];
    if (!handler)
      throw new MedusaError(
        MedusaError.Types.NOT_FOUND,
        "Native negotiation operation not found",
      );
    const execute = async () => {
      let p: any = await service(req.scope)
        .retrieveProposition(req.params.proposition_id)
        .catch(() => null);
      const binding = await requireCompanyDraft(req.scope, req.params.id);
      assertNativeDraftIdentity(p, req.params.id, binding);
      assertNegotiationOrigin(req.scope, p.origin);
      const company = await b2b(req.scope).retrieveCompany(p.company_id);
      await assertPropositionTransferComplete(req.scope, p);
      if (req.method !== "GET") {
        const bodies = [...new Set([req.body, req.validatedBody])].filter(
          (value): value is Record<string, any> =>
            !!value && typeof value === "object",
        );
        // A rejected immutable field must not first stage a new commercial
        // revision. Keep this check under the existing draft/proposition leases.
        if (operation === "draft-orders" && req.method === "POST" && bodies.some(value => value.sales_channel_id !== undefined))
          await assertCompanyDraftSalesChannelMutable(req.scope, req.params.id);
        let stored: Record<string, any> | null = null;
        if (bodies.some((value) => value.metadata !== undefined)) {
          const { data } = await query(req.scope).graph({
            entity: "order",
            fields: ["id", "metadata"],
            filters: { id: req.params.id },
          });
          stored = (data[0]?.metadata ?? null) as Record<string, any> | null;
        }
        for (const value of bodies) {
          const metadata = protectProvenance(value, stored);
          if (metadata) value.metadata = metadata;
        }
        const update = nativeEditTransition(
          p,
          nativeEditRevision(req),
          (req as any).auth_context.actor_id,
          { operation, method: req.method },
        );
        await assertCommercialDraftMutable(req.scope, p);
        if (update) {
          const result = await service(req.scope).applyCommercialFact({
            id: p.id,
            company_id: p.company_id,
            expect: { revision: p.revision, status: p.status },
            update,
            fact: "revision_changed",
            actor: { type: "user", id: (req as any).auth_context.actor_id },
          });
          p = result.proposition;
        }
      }
      if (req.method !== "GET") await assertPropositionLease(p.id);
      const revision = p.revision;
      res.setHeader("X-B2B-Proposition-Revision", String(revision));
      res.setHeader("Cache-Control", "private, no-store");
      const json = res.json.bind(res);
      res.json = ((value: any) =>
        json({
          ...value,
          proposition_revision: revision,
          ...(value.order
            ? {
                order: {
                  ...value.order,
                  company_id: p.company_id,
                  company: attributedCompany(binding, { name: company.name }),
                  b2b_context: binding,
                },
              }
            : {}),
        })) as typeof res.json;
      try {
        return await handler(req, res);
      } finally {
        res.json = json;
      }
    };
    // Native detail screens issue independent queries concurrently. Read-only
    // operations keep all ownership checks, without contending for a write lease.
    return req.method === "GET"
      ? execute()
      : withPropositionLease(req.scope, `draft:${req.params.id}`, () =>
          withPropositionLease(req.scope, req.params.proposition_id, execute),
        );
  };
}
const prefix = "/admin/b2b/sales-proposals/:proposition_id/native";
export const nativeNegotiationMiddlewares = [
  ...companyDraftOrderMiddlewares
    .filter((route) =>
      String(route.matcher).startsWith("/admin/b2b/draft-orders/:id"),
    )
    .map((route) => ({
      ...route,
      middlewares: [requireGlobalAdminContext, ...(route.middlewares ?? [])],
      matcher: String(route.matcher).replace(
        "/admin/b2b/draft-orders",
        prefix + "/draft-orders",
      ),
    })),
  ...adminOrderRoutesMiddlewares
    .filter(
      (route) =>
        typeof route.matcher === "string" &&
        [
          "/admin/orders/:id",
          "/admin/orders/:id/preview",
          "/admin/orders/:id/changes",
          "/admin/orders/:id/shipping-options",
        ].includes(route.matcher),
    )
    .map((route) => ({
      ...route,
      middlewares: [requireGlobalAdminContext, ...(route.middlewares ?? [])],
      method: ["GET" as const],
      matcher: String(route.matcher).replace(
        "/admin/orders",
        prefix + "/orders",
      ),
    })),
];

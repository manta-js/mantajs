import { protectStripeSessions } from "../lib/stripe-projection";
import { AdminGetB2BCampaignsParams } from "./admin/b2b/campaigns/validators";
import { offerCompanyOptionsMiddlewares } from "../lib/offer-company-options";
import { listTransformQueryConfig as campaignListQueryConfig } from "@medusajs/medusa/api/admin/campaigns/query-config";
import { adminCampaignRoutesMiddlewares } from "@medusajs/medusa/api/admin/campaigns/middlewares";
import { campaignList, campaignResource, campaignResponse, promotionResponse, commercialIdentityFields, promotionCampaign, campaignPromotions } from "../lib/campaign-segmentation";

import { authorizeAdmin as authorize, requireGlobalAdminContext } from "../lib/authorize-admin";
import {
  defineMiddlewares,
  authenticate,
  validateAndTransformQuery,
  validateAndTransformBody,
} from "@medusajs/framework/http";
import { nativeGuard } from "../lib/guard";
import { guardStoreCommerceMode, isPublicStoreBootstrap, isInvitationIdentityClaim } from "../lib/store-access";
import { guardCoreWorkflowMutation } from "../lib/workflow-http";
import {
  guardOrderProvenance,
  guardWorkflowProvenance,
} from "../lib/provenance";
import { rejectCrossCommerceFields } from "../lib/commerce-fields";
import { companySearchMiddlewares } from "../lib/company-search";
import { salesListSelectionRoutes } from "../lib/sales-list-selection";
import { companyCatalogMiddlewares } from "../lib/company-catalog";
import { companyDraftOrderMiddlewares } from "../lib/drafts";
import { restrictNativeOrderList } from "../lib/order-segmentation";
import {
  b2bReservationResourceMatcher,
  guardB2BReservationLine,
  guardB2BReservationResource,
  guardNativeReservationResource,
  guardReservationLine,
  nativeReservationResourceMatcher,
  restrictB2BReservationList,
  restrictNativeReservationList,
} from "../lib/reservation-segmentation";
import { companyOrderListMiddlewares } from "../lib/company-order-list";
import {
  b2bOrderResourceMatcher,
  buyerResourceMatcher,
  guardB2BOrderResource,
  guardB2CCustomerGroupMembers,
  guardBuyerResource,
  guardNativeCustomerResource,
  guardNativeOrderResource,
  nativeCustomerResourceMatcher,
  nativeOrderResourceMatcher,
  restrictNativeCustomerExport,
  restrictNativeCustomerList,
  restrictNativeDraftOrderList,
} from "../lib/native-segmentation";
import {
  buyerCandidateMiddlewares,
  buyerRouteMiddlewares,
} from "../lib/buyers";
import {
  b2bOrderFlowResourceMatcher,
  guardB2BOrderFlowResource,
  guardFlowOrder,
  guardNativeOrderFlowResource,
  nativeOrderFlowResourceMatcher,
  restrictOrderFlowList,
} from "../lib/order-flow-segmentation";
import {
  b2bPriceListResourceMatcher,
  b2bPriceListRules,
  b2bPromotionResourceMatcher,
  b2bPromotionRules,
  guardB2BPriceList,
  guardB2BPromotion,
  guardNativePriceList,
  guardNativePromotion,
  guardPromotionRuleBatch,
  nativePriceListResourceMatcher,
  nativePriceListRules,
  nativePromotionResourceMatcher,
  nativePromotionRules,
  restrictB2BPriceListList,
  restrictB2BPromotionList,
  restrictNativePriceListList,
  restrictNativePromotionList,
} from "../lib/commercial-segmentation";
import { companyTargetSchema } from "../lib/audiences";
import { AdminCreatePriceList } from "@medusajs/medusa/api/admin/price-lists/validators";
import { adminPriceListsRoutesMiddlewares } from "@medusajs/medusa/api/admin/price-lists/middlewares";
import { adminPromotionRoutesMiddlewares } from "@medusajs/medusa/api/admin/promotions/middlewares";
import { adminOrderRoutesMiddlewares } from "@medusajs/medusa/api/admin/orders/middlewares";
import { adminReservationRoutesMiddlewares } from "@medusajs/medusa/api/admin/reservations/middlewares";
import { adminReturnRoutesMiddlewares } from "@medusajs/medusa/api/admin/returns/middlewares";
import { adminClaimRoutesMiddlewares } from "@medusajs/medusa/api/admin/claims/middlewares";
import { adminExchangeRoutesMiddlewares } from "@medusajs/medusa/api/admin/exchanges/middlewares";
import { adminOrderChangesRoutesMiddlewares } from "@medusajs/medusa/api/admin/order-changes/middlewares";
import { adminOrderEditRoutesMiddlewares } from "@medusajs/medusa/api/admin/order-edits/middlewares";
import { adminPaymentRoutesMiddlewares } from "@medusajs/medusa/api/admin/payments/middlewares";
import { adminPaymentCollectionsMiddlewares } from "@medusajs/medusa/api/admin/payment-collections/middlewares";
import { adminFulfillmentsRoutesMiddlewares } from "@medusajs/medusa/api/admin/fulfillments/middlewares";
import { adminSearchRoutesMiddlewares } from "@medusajs/medusa/api/admin/search/middlewares";
import { z } from "@medusajs/framework/zod";
import type {
  MiddlewareFunction,
  MedusaRequest,
  MedusaResponse,
  MedusaNextFunction,
  MiddlewareRoute,
} from "@medusajs/framework/http";
import { AdminGetOrdersParams } from "@medusajs/medusa/api/admin/orders/validators";
import { exportTransformQueryConfig } from "@medusajs/medusa/api/admin/orders/query-config";
/**
 * Mirror native middlewares (RBAC, validation, query config) on the B2B prefix.
 * `extra` appends Core boundaries after the native chain, keyed by
 * "METHOD /suffix" relative to the family path.
 */
function withGlobalAdminContext(route: MiddlewareRoute): MiddlewareRoute {
  return {
    ...route,
    middlewares: [requireGlobalAdminContext, ...(route.middlewares ?? [])],
  };
}

function mirrorOnB2B(
  native: MiddlewareRoute[],
  path: string,
  extra: Record<string, MiddlewareFunction[]> = {},
  skip: RegExp = /$^/,
) {
  return native
    .filter((route) => !skip.test(String(route.matcher)))
    .map((route) => {
      const suffix = String(route.matcher).slice(path.length);
      const key = `${[route.method ?? []].flat().join()} ${suffix}`;
      return {
        ...route,
        matcher: path.replace("/admin", "/admin/b2b") + suffix,
        // A family ancestor may attach RBAC scope after the broad B2B guard.
        // Recheck at the leaf before native authorization or any route effect.
        middlewares: [
          requireGlobalAdminContext,
          ...(route.middlewares ?? []),
          ...(extra[key] ?? []),
        ],
      };
    });
}

const validateB2BPriceListCreate = validateAndTransformBody(
  AdminCreatePriceList.extend({
    additional_data: z
      .object({ b2b_audience: companyTargetSchema })
      .strict()
      .optional(),
  }),
);

const b2bPriceListMiddlewares = mirrorOnB2B(
  adminPriceListsRoutesMiddlewares,
  "/admin/price-lists",
  {
    "GET ": [restrictB2BPriceListList],
    "POST ": [b2bPriceListRules],
    "POST /:id": [b2bPriceListRules],
  },
).map((route) =>
  route.matcher === "/admin/b2b/price-lists" &&
  [route.method ?? []].flat().includes("POST")
    ? {
        ...route,
        middlewares: route.middlewares.map((middleware) =>
          middleware.name === "validateBody"
            ? validateB2BPriceListCreate
            : middleware,
        ),
      }
    : route,
);

const storeCustomerAuth = authenticate("customer", ["session", "bearer"]);
const invitationIdentityAuth = authenticate("customer", ["bearer"], {
  allowUnregistered: true,
});

function authenticateB2BStore(
  req: MedusaRequest,
  res: MedusaResponse,
  next: MedusaNextFunction,
) {
  if (isPublicStoreBootstrap(req)) return next();
  return isInvitationIdentityClaim(req)
    ? invitationIdentityAuth(req, res, next)
    : storeCustomerAuth(req, res, next);
}

export default defineMiddlewares({
  routes: [
    ...salesListSelectionRoutes,
    { matcher: "/admin/b2b/payment-overview", method: ["GET"], middlewares: [authorize([{ resource: "payment", operation: "read" }, { resource: "order", operation: "read" }])] },
    {
      matcher: "/admin/b2b/companies/:company_id/buyers/create",
      method: ["POST"],
      middlewares: [authorize([{ resource: "customer", operation: "create" }])],
    },
    // Cross-commerce field expansions answer 400 before any native query.
    { matcher: "/admin/*", middlewares: [rejectCrossCommerceFields] },
    {
      matcher:
        /^\/admin\/workflows-executions\/[^/]+\/(?:run|steps\/(?:success|failure))\/?$/i,
      method: ["POST"],
      middlewares: [guardCoreWorkflowMutation],
    },
    {
      matcher: "/admin/workflows-executions/:workflow_id/run",
      method: ["POST"],
      middlewares: [guardWorkflowProvenance],
    },
    // Company provenance stays server-owned on every order or draft write.
    ...[
      "/admin/draft-orders",
      "/admin/draft-orders/:id",
      "/admin/b2b/draft-orders/:id",
      "/admin/orders/:id",
      "/admin/b2b/orders/:id",
    ].map((matcher) => ({
      matcher,
      method: ["POST" as const],
      middlewares: [guardOrderProvenance],
    })),
    // Resource guards: regex matchers run before every native route middleware.
    {
      matcher: nativeOrderResourceMatcher,
      middlewares: [guardNativeOrderResource],
    },
    { matcher: b2bOrderResourceMatcher, middlewares: [guardB2BOrderResource] },
    {
      matcher: nativeCustomerResourceMatcher,
      middlewares: [guardNativeCustomerResource],
    },
    { matcher: buyerResourceMatcher, middlewares: [guardBuyerResource] },
    {
      matcher: nativePriceListResourceMatcher,
      middlewares: [guardNativePriceList],
    },
    { matcher: b2bPriceListResourceMatcher, middlewares: [guardB2BPriceList] },
    {
      matcher: nativePromotionResourceMatcher,
      middlewares: [guardNativePromotion],
    },
    { matcher: b2bPromotionResourceMatcher, middlewares: [guardB2BPromotion] },
    { matcher: /^\/admin\/campaigns\/[^/]+/i, middlewares: [campaignResource("b2c")] },
    { matcher: /^\/admin\/b2b\/campaigns\/[^/]+/i, middlewares: [campaignResource("b2b")] },
    { matcher: "/admin/promotions", middlewares: [promotionResponse("b2c")] },
    { matcher: "/admin/promotions/*", middlewares: [promotionResponse("b2c")] },
    { matcher: "/admin/b2b/promotions", middlewares: [promotionResponse("b2b")] },
    { matcher: "/admin/b2b/promotions/*", middlewares: [promotionResponse("b2b")] },
    { matcher: "/admin/campaigns", middlewares: [campaignResponse("b2c")] },
    { matcher: "/admin/campaigns/*", middlewares: [campaignResponse("b2c")] },
    { matcher: "/admin/b2b/campaigns", middlewares: [campaignResponse("b2b")] },
    { matcher: "/admin/b2b/campaigns/*", middlewares: [campaignResponse("b2b")] },
    {
      matcher: nativeOrderFlowResourceMatcher,
      middlewares: [guardNativeOrderFlowResource],
    },
    {
      matcher: b2bOrderFlowResourceMatcher,
      middlewares: [guardB2BOrderFlowResource],
    },
    {
      matcher: nativeReservationResourceMatcher,
      middlewares: [guardNativeReservationResource],
    },
    {
      matcher: b2bReservationResourceMatcher,
      middlewares: [guardB2BReservationResource],
    },
    ...companyCatalogMiddlewares,
    ...companySearchMiddlewares,
    ...companyDraftOrderMiddlewares.map(withGlobalAdminContext),
    ...buyerRouteMiddlewares.map(withGlobalAdminContext),
    {
      matcher: "/admin/b2b/companies/:company_id/buyer-candidates",
      method: ["GET"],
      middlewares: [authorize([{ resource: "customer", operation: "read" }])],
    },
    ...buyerCandidateMiddlewares.map(withGlobalAdminContext),
    // Native order validation and query configs, mirrored on the B2B prefix.
    // Transfers stay native-only: a transfer would move the Company attribution.
    ...adminOrderRoutesMiddlewares
      .filter(
        (route) =>
          typeof route.matcher === "string" &&
          route.matcher.startsWith("/admin/orders/:id") &&
          !route.matcher.includes("/transfer"),
      )
      .map((route) => ({
        ...route,
        matcher: String(route.matcher).replace(
          "/admin/orders",
          "/admin/b2b/orders",
        ),
      }))
      .map(withGlobalAdminContext),
    // Native price list and promotion routes mirrored on the B2B prefix with
    // their native policies; the audience API keeps its own update policy.
    ...b2bPriceListMiddlewares,
    ...mirrorOnB2B(
      adminPromotionRoutesMiddlewares,
      "/admin/promotions",
      {
        "GET ": [commercialIdentityFields, restrictB2BPromotionList],
        "GET /:id": [commercialIdentityFields],
        "POST ": [b2bPromotionRules, promotionCampaign("b2b"), commercialIdentityFields],
        "POST /:id": [b2bPromotionRules, promotionCampaign("b2b"), commercialIdentityFields],
        "POST /:id/rules/batch": [guardPromotionRuleBatch],
        "POST /:id/target-rules/batch": [guardPromotionRuleBatch],
        "POST /:id/buy-rules/batch": [guardPromotionRuleBatch],
      },
    ),
    ...mirrorOnB2B(adminCampaignRoutesMiddlewares.map((route) =>
      route.matcher === "/admin/campaigns" && [route.method ?? []].flat().includes("GET")
        ? { ...route, middlewares: route.middlewares!.map((middleware) =>
            middleware.name === "validateQuery"
              ? validateAndTransformQuery(AdminGetB2BCampaignsParams, campaignListQueryConfig)
              : middleware) }
        : route), "/admin/campaigns", {
      "GET ": [commercialIdentityFields, campaignList("b2b")],
      "GET /:id": [commercialIdentityFields],
      "POST ": [commercialIdentityFields],
      "POST /:id": [commercialIdentityFields],
      "POST /:id/promotions": [campaignPromotions("b2b"), commercialIdentityFields],
    }),
    { matcher: "/admin/campaigns", method: ["GET"], middlewares: [campaignList("b2c")] },
    { matcher: "/admin/campaigns/:id/promotions", method: ["POST"], middlewares: [campaignPromotions("b2c"), commercialIdentityFields] },
    ...["/admin/promotions", "/admin/promotions/:id"].map((matcher) => ({
      matcher, method: ["POST" as const], middlewares: [promotionCampaign("b2c")],
    })),
    ...["/admin/promotions", "/admin/promotions/:id", "/admin/campaigns", "/admin/campaigns/:id"].map((matcher) => ({
      matcher, method: ["GET" as const, "POST" as const], middlewares: [commercialIdentityFields],
    })),
    // Order flows of Company orders, mirrored with their native policies.
    // Fulfillments only mirror cancellation: Company fulfillments are created
    // and shipped through /admin/b2b/orders, where payment policies apply.
    // Reservations on Company order lines, mirrored with their native policies.
    // The native update contract cannot move a reservation to another line.
    ...mirrorOnB2B(adminReservationRoutesMiddlewares, "/admin/reservations", {
      "GET ": [restrictB2BReservationList],
      "POST ": [guardB2BReservationLine],
    }),
    ...mirrorOnB2B(adminReturnRoutesMiddlewares, "/admin/returns", {
      "GET ": [restrictOrderFlowList("returns", "company")],
      "POST ": [guardFlowOrder("company")],
    }),
    ...mirrorOnB2B(adminClaimRoutesMiddlewares, "/admin/claims", {
      "GET ": [restrictOrderFlowList("claims", "company")],
      "POST ": [guardFlowOrder("company")],
    }),
    ...mirrorOnB2B(adminExchangeRoutesMiddlewares, "/admin/exchanges", {
      "GET ": [restrictOrderFlowList("exchanges", "company")],
      "POST ": [guardFlowOrder("company")],
    }),
    ...mirrorOnB2B(adminOrderChangesRoutesMiddlewares, "/admin/order-changes"),
    ...mirrorOnB2B(adminOrderEditRoutesMiddlewares, "/admin/order-edits", {
      "POST ": [guardFlowOrder("company")],
    }),
    ...mirrorOnB2B(
      adminPaymentRoutesMiddlewares,
      "/admin/payments",
      { "GET ": [restrictOrderFlowList("payments", "company")] },
      /payment-providers/,
    ),
    ...mirrorOnB2B(
      adminPaymentCollectionsMiddlewares,
      "/admin/payment-collections",
      {
        "POST ": [guardFlowOrder("company")],
      },
    ),
    ...mirrorOnB2B(
      adminFulfillmentsRoutesMiddlewares,
      "/admin/fulfillments",
      {},
      /^\/admin\/fulfillments(?:\/:id\/shipment)?$/,
    ),
    // Global search: native authentication and validator on the B2B prefix.
    ...mirrorOnB2B(adminSearchRoutesMiddlewares, "/admin/search"),
    ...(
      [
        ["price-lists", "price_list"],
        ["promotions", "promotion"],
      ] as const
    ).flatMap(([path, resource]) => [{
      matcher: `/admin/b2b/${path}/:id/audience`,
      method: ["GET" as const],
      middlewares: [authorize([{ resource, operation: "read" }])],
    }, {
      matcher: `/admin/b2b/${path}/:id/audience`,
      method: ["POST" as const],
      middlewares: [authorize([{ resource, operation: "update" }])],
    }, {
      matcher: `/admin/b2b/${path}/:id/audience/validate`,
      method: ["POST" as const],
      middlewares: [authorize([{ resource, operation: "update" }])],
    }]),
    ...offerCompanyOptionsMiddlewares,
    // Company order lists: native list validator and query config, Company scope in SQL.
    ...companyOrderListMiddlewares.map(withGlobalAdminContext),
    {
      matcher: "/admin/b2b/orders/export",
      method: ["POST"],

      middlewares: [
        authorize([{ resource: "order", operation: "read" }]),
        validateAndTransformQuery(
          AdminGetOrdersParams.and(
            z.object({
              company_id: z.string().min(1).optional(),
            }),
          ),
          exportTransformQueryConfig,
        ),
      ],
    },
    ...(
      [
        ["companies", "b2b_company"],
        ["company-groups", "b2b_company_group"],
        ["orders", "order"],
        ["draft-orders", "order"],
        ["carts", "b2b_company"],
        ["customers", "customer"],
        ["buyers", "customer"],
      ] as const
    ).flatMap(([path, resource]) => [
      {
        matcher: new RegExp(`^/admin/b2b/${path}(?:/|$)`, "i"),
        method: ["GET" as const],
        middlewares: [authorize([{ resource, operation: "read" }])],
      },
      {
        matcher: `/admin/b2b/${path}`,
        method: ["POST" as const],
        middlewares: [authorize([{ resource, operation: "create" }])],
      },
      {
        matcher: new RegExp(
          path === "orders"
            ? "^/admin/b2b/orders/(?!export(?:/|$)).+"
            : `^/admin/b2b/${path}/.+`,
          "i",
        ),
        method: ["POST" as const],
        middlewares: [authorize([{ resource, operation: "update" }])],
      },
      {
        matcher: new RegExp(
          path === "company-groups"
            ? `^/admin/b2b/${path}/[^/]+/.+`
            : `^/admin/b2b/${path}/.+`,
          "i",
        ),
        method: ["DELETE" as const],
        middlewares: [authorize([{ resource, operation: "update" }])],
      },
    ]),
    {
      matcher: "/admin/b2b/companies/:company_id/buyers/:customer_id/role",
      method: ["POST"],
      middlewares: [authorize([{ resource: "b2b_company", operation: "update" }])],
    },
    {
      matcher: "/admin/b2b/carts/:id/draft",
      method: ["POST"],
      middlewares: [authorize([{ resource: "order", operation: "create" }])],
    },
    {
      matcher: "/admin/b2b/commerce-context",
      method: ["GET"],
      middlewares: [authorize([{ resource: "customer", operation: "read" }])],
    },
    {
      matcher: "/admin/b2b/settings/commerce",
      method: ["GET"],
      middlewares: [authorize([{ resource: "store", operation: "read" }])],
    },
    {
      matcher: "/admin/b2b/settings/commerce",
      method: ["POST"],
      middlewares: [authorize([{ resource: "store", operation: "update" }])],
    },
    {
      matcher: "/admin/b2b/company-groups/:group_id",
      method: ["DELETE"],
      middlewares: [
        authorize([{ resource: "b2b_company_group", operation: "delete" }]),
      ],
    },
    {
      matcher: "/admin/orders",
      method: ["GET"],
      middlewares: [restrictNativeOrderList],
    },
    {
      matcher: "/admin/orders/export",
      method: ["POST"],
      middlewares: [restrictNativeOrderList],
    },
    {
      matcher: "/admin/draft-orders",
      method: ["GET"],
      middlewares: [restrictNativeDraftOrderList],
    },
    {
      matcher: "/admin/customers",
      method: ["GET"],
      middlewares: [restrictNativeCustomerList],
    },
    {
      matcher: "/admin/customers/export",
      method: ["POST"],
      middlewares: [restrictNativeCustomerExport],
    },
    {
      matcher: "/admin/price-lists",
      method: ["GET"],
      middlewares: [restrictNativePriceListList],
    },
    {
      matcher: "/admin/promotions",
      method: ["GET"],
      middlewares: [restrictNativePromotionList],
    },
    // Native reservations: Company order lines stay out of reads and creation.
    {
      matcher: "/admin/reservations",
      method: ["GET"],
      middlewares: [restrictNativeReservationList],
    },
    {
      matcher: "/admin/reservations",
      method: ["POST"],
      middlewares: [guardReservationLine],
    },
    ...["/admin/price-lists", "/admin/price-lists/:id"].map((matcher) => ({
      matcher,
      method: ["POST" as const],
      middlewares: [nativePriceListRules],
    })),
    ...["/admin/promotions", "/admin/promotions/:id"].map((matcher) => ({
      matcher,
      method: ["POST" as const],
      middlewares: [nativePromotionRules],
    })),
    ...["rules", "target-rules", "buy-rules"].map((type) => ({
      matcher: `/admin/promotions/:id/${type}/batch`,
      method: ["POST" as const],
      middlewares: [guardPromotionRuleBatch],
    })),
    ...(["returns", "claims", "exchanges", "payments"] as const).map(
      (flow) => ({
        matcher: `/admin/${flow}`,
        method: ["GET" as const],
        middlewares: [restrictOrderFlowList(flow, "personal")],
      }),
    ),
    ...[
      "returns",
      "claims",
      "exchanges",
      "payment-collections",
      "fulfillments",
      "order-edits",
    ].map((flow) => ({
      matcher: `/admin/${flow}`,
      method: ["POST" as const],
      middlewares: [guardFlowOrder("personal")],
    })),
    {
      matcher: "/admin/customer-groups/:id/customers",
      method: ["POST"],
      middlewares: [guardB2CCustomerGroupMembers],
    },
    ...["admission-requests", "admission-settings", "invitations"].flatMap((resource) => [{
      matcher: new RegExp(`^/admin/b2b/${resource}(?:/|$)`, "i"),
      method: ["GET" as const],
      middlewares: [authorize([{ resource: "b2b_company", operation: "read" }])],
    }, {
      matcher: new RegExp(`^/admin/b2b/${resource}(?:/|$)`, "i"),
      method: ["POST" as const],
      middlewares: [authorize([{ resource: "b2b_company", operation: "update" }])],
    }]),
    { matcher: "/store/*", middlewares: [guardStoreCommerceMode, nativeGuard] },
    {
      matcher: "/store/b2b/*",
      middlewares: [
        (_req: MedusaRequest, res: MedusaResponse, next: MedusaNextFunction) => {
          res.vary("X-Manta-Company-Id");
          protectStripeSessions(res);
          next();
        },
        authenticateB2BStore,
      ],
    },
    {
      matcher: "/admin/b2b/*",
      middlewares: [
        authenticate("user", ["session", "bearer", "api-key"]),
        requireGlobalAdminContext,
        (
          _req: MedusaRequest,
          res: MedusaResponse,
          next: MedusaNextFunction,
        ) => {
          res.setHeader("Cache-Control", "private, no-store");
          next();
        },
      ],
    },
  ],
});

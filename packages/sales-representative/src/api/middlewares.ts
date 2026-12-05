import type { HttpTypes, MedusaContainer } from "@medusajs/framework/types";
import "@mantajs/core/types/rbac";
import { authorizeAdmin } from "@mantajs/core/lib/authorize-admin";
import { asValue } from "@medusajs/framework/awilix";
import {
  authenticate,
  defineMiddlewares,
  type MedusaRequest,
  type MedusaResponse,
  type MedusaNextFunction,
} from "@medusajs/framework/http";
import { MedusaError, Modules } from "@medusajs/framework/utils";
import {
  SALES_SCOPE_KEY,
  assertSalesCompany,
  type SalesRequestScope,
  salesResourceFilter,
  withSalesFilter,
} from "@mantajs/core/sales-scope";

const forbidden = () => {
  throw new MedusaError(
    MedusaError.Types.FORBIDDEN,
    "This operation is unavailable in restricted portfolio mode",
  );
};
const notFound = () => {
  throw new MedusaError(
    MedusaError.Types.NOT_FOUND,
    "Company resource not found",
  );
};
const referenceReads = new Set([
  "products",
  "product-variants",
  "product-categories",
  "product-types",
  "product-tags",
  "regions",
  "currencies",
  "countries",
  "sales-channels",
  "shipping-options",
  "shipping-profiles",
  "stock-locations",
  "tax-regions",
  "tax-rates",
  "payment-providers",
  "stores",
  "feature-flags",
  "locales",
]);
const referenceFields: Record<string, string> = {
  products:
    "id,title,handle,status,thumbnail,description,subtitle,*images,*options,variants.id,variants.title,variants.sku,variants.barcode,variants.manage_inventory,variants.allow_backorder,variants.created_at,variants.updated_at,variants.inventory_quantity,variants.inventory_items.inventory.id,variants.inventory_items.inventory.location_levels.id,variants.options.*",
  "product-variants":
    "id,title,sku,barcode,product_id,manage_inventory,allow_backorder,created_at,updated_at,inventory_quantity,inventory_items.inventory.id,inventory_items.inventory.location_levels.id,*options,product.id,product.title,product.thumbnail",
  "product-categories":
    "id,name,handle,description,is_active,is_internal,parent_category_id",
  "product-types": "id,value",
  "product-tags": "id,value",
  regions:
    "id,name,currency_code,countries.iso_2,countries.display_name,countries.iso_3",
  currencies: "code,symbol,symbol_native,name,decimal_digits",
  countries: "iso_2,iso_3,num_code,name,display_name",
  "sales-channels": "id,name,description,is_disabled",
  "shipping-options":
    "id,name,price_type,provider_id,shipping_profile_id,service_zone_id",
  "shipping-profiles": "id,name,type",
  "stock-locations":
    "id,name,address.id,address.address_1,address.city,address.country_code",
  "tax-regions":
    "id,country_code,province_code,parent_id,automatic_taxes_enabled",
  "tax-rates": "id,name,code,rate,tax_region_id",
  "payment-providers": "id,is_enabled",
  stores:
    "id,name,default_currency_code,default_sales_channel_id,default_region_id,default_location_id,supported_currencies.currency_code,supported_currencies.is_default",
};
const ownPluginReads = new Set([
  "sales-representative-context",
  "sales-representative-reports",
]);
const scopedFamilies = new Set([
  "companies",
  "company-groups",
  "buyers",
  "orders",
  "draft-orders",
  "order-edits",
  "carts",
  "sales-proposals",
  "quote-requests",
  "propositions",
  "negotiations",
  "returns",
  "claims",
  "exchanges",
  "order-changes",
  "payments",
  "payment-collections",
  "fulfillments",
]);

async function guardCompany(scope: MedusaContainer, id: unknown) {
  if (typeof id !== "string" || !id) notFound();
  await assertSalesCompany(scope, id as string);
}
async function guardOrder(scope: MedusaContainer, id: string) {
  const [context] = await scope
    .resolve<any>("b2b_core")
    .listOrderContexts({ order_id: id }, { take: 1 });
  if (!context) notFound();
  await guardCompany(scope, context.company_id);
}
async function guardCustomer(scope: MedusaContainer, id: string) {
  const [buyer] = await scope
    .resolve<any>("b2b_core")
    .listBuyers(
      withSalesFilter(scope, { customer_id: id, active: true }, "owned"),
      { take: 1, select: ["id"] },
    );
  if (!buyer) notFound();
}
async function guardResource(req: MedusaRequest, family: string, id?: string) {
  if (!id || ["export", "filter-options", "payment-providers"].includes(id))
    return;
  if (family === "companies") return guardCompany(req.scope, id);
  if (["orders", "draft-orders", "order-edits"].includes(family))
    return guardOrder(req.scope, id);
  if (family === "buyers") return guardCustomer(req.scope, id);
  if (family === "company-groups") {
    const [group] = await req.scope
      .resolve<any>("b2b_core")
      .listCompanyGroups(
        { id, ...salesResourceFilter(req.scope, "group") },
        { take: 1 },
      );
    if (!group) notFound();
  }
  if (family === "carts") {
    const [context] = await req.scope
      .resolve<any>("b2b_core")
      .listCartContexts({ cart_id: id }, { take: 1 });
    if (!context) notFound();
    await guardCompany(req.scope, context.company_id);
  }
  if (
    [
      "sales-proposals",
      "quote-requests",
      "propositions",
      "negotiations",
    ].includes(family)
  ) {
    const service = req.scope.resolve<any>("b2b_proposition_management", {
      allowUnregistered: true,
    });
    const p = service
      ? await service.retrieveProposition(id).catch(() => undefined)
      : undefined;
    if (!p) notFound();
    await guardCompany(req.scope, p.company_id);
  }
}

/** Global guard runs before the resource handler; each list adds its SQL predicate
 * at its own query boundary, after native validation. No client filter grants access. */
export async function salesPortfolioGuard(
  req: MedusaRequest,
  res: MedusaResponse,
  next: MedusaNextFunction,
) {
  const actor = (req as any).auth_context;
  if (actor?.actor_id && actor?.actor_type)
    req.scope.register({
      manta_document_requester: asValue({
        actor_id: actor.actor_id,
        actor_type: actor.actor_type,
      }),
    });
  const service = req.scope.resolve<any>("sales_representative");
  // Previously issued keys must not survive their creator becoming restricted.
  if (actor?.actor_type === "api-key") {
    const key = await req.scope
      .resolve<any>(Modules.API_KEY)
      .retrieveApiKey(actor.actor_id);
    const owner = key.created_by
      ? await service.getProfile(key.created_by)
      : null;
    if (owner && (!owner.active || owner.mode === "restricted")) forbidden();
    return next();
  }
  if (actor?.actor_type !== "user" || !actor.actor_id) return next();
  const profile = await service.getProfile(actor.actor_id);
  const restricted = profile?.mode === "restricted";
  const originalQuery = req.query ?? {};
  const {
    portfolio,
    sales_representative_id: selectedUser,
    unassigned,
    ...query
  } = originalQuery;
  if (portfolio !== undefined && !["mine", "all"].includes(String(portfolio)))
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      "Use portfolio=mine or portfolio=all",
    );
  if (
    selectedUser !== undefined &&
    (typeof selectedUser !== "string" ||
      !selectedUser ||
      selectedUser.length > 200)
  )
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      "Invalid sales representative selection",
    );
  if (
    unassigned !== undefined &&
    !["true", "false"].includes(String(unassigned))
  )
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      "Invalid unassigned selection",
    );
  const choices =
    Number(portfolio === "mine") +
    Number(Boolean(selectedUser)) +
    Number(unassigned === "true");
  if (choices > 1)
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      "Choose one portfolio filter",
    );
  if (
    restricted &&
    (portfolio === "all" ||
      (selectedUser && selectedUser !== actor.actor_id) ||
      unassigned === "true")
  )
    forbidden();
  const selection: SalesRequestScope = {
    actor_id: actor.actor_id,
    restricted,
    ...(restricted || portfolio === "mine"
      ? { user_ids: [actor.actor_id] }
      : selectedUser
        ? { user_ids: [String(selectedUser)] }
        : {}),
    ...(unassigned === "true" ? { unassigned: true } : {}),
  };
  // Native query schemas must not receive extension-only parameters.
  Object.defineProperty(req, "query", {
    value: query,
    configurable: true,
    writable: true,
    enumerable: true,
  });
  req.scope.register({ [SALES_SCOPE_KEY]: asValue(selection) });
  res.setHeader("Cache-Control", "private, no-store");
  const segments = req.originalUrl
    .split("?")[0]
    .split("/")
    .filter(Boolean)
    .map(decodeURIComponent);
  // Express routes are case-insensitive; preserve identifiers while normalizing
  // every static path comparison used by the authorization boundary.
  const routeSegments = segments.map((part) => part.toLowerCase());
  const isB2B = routeSegments[1] === "b2b";
  const family = routeSegments[isB2B ? 2 : 1] ?? "";
  const id = segments[isB2B ? 3 : 2];
  const read = ["GET", "HEAD"].includes(req.method.toUpperCase());
  const inactive = Boolean(profile && !profile.active);
  // Inactive identities still need the native authenticated shell to reach the
  // informative Sales context; they must never fall back to an unprofiled Admin.
  if ((restricted || inactive) && !isB2B) {
    // ProtectedRoute waits for the real module discovery before it installs
    // native permission providers. Never fabricate an absent RBAC module.
    if (family === "modules" && segments.length === 2 && read) return next();
    // Product announcements retain the installed Cloud handler and its native
    // policy. No other Cloud configuration or preference API is admitted.
    if (
      family === "cloud" &&
      routeSegments[2] === "announcements" &&
      segments.length === 3 &&
      read
    )
      return next();
    // Restricted Admins use built-in shell layouts. Stored custom widget keys,
    // sections and metadata can contain application/Company-specific data.
    if (family === "layouts" && read) {
      if (
        segments.length === 4 &&
        ["sidebar", "settings.sidebar", "topbar"].includes(routeSegments[2]) &&
        routeSegments[3] === "configuration" &&
        Object.keys(query).length === 0
      )
        return res.json({
          personal_configuration: null,
          default_configuration: null,
          active_scope: "default",
        } satisfies HttpTypes.AdminLayoutConfigurationResponse);
      // The shell only asks whether any customization is effective; restricted
      // profiles have none. Do not expose the global configuration directory.
      if (
        segments.length === 3 &&
        routeSegments[2] === "configurations" &&
        Object.keys(query).length === 2 &&
        String(query.limit) === "1" &&
        query.fields === "id"
      )
        return res.json({
          layout_configurations: [],
          count: 0,
          offset: 0,
          limit: 1,
        } satisfies HttpTypes.AdminLayoutConfigurationListResponse);
    }
    // Global index administration/search is unavailable to this profile. Use
    // the native disabled shape, without reading schemas or sync metadata.
    if (
      family === "search-indexes" &&
      segments.length === 2 &&
      read &&
      Object.keys(query).length === 0
    )
      return res.json({
        search_indexes: [],
        enabled: false,
      } satisfies HttpTypes.AdminSearchIndexListResponse);
    if (
      inactive &&
      family === "users" &&
      routeSegments[2] === "me" &&
      segments.length === 3 &&
      read
    ) {
      query.fields =
        "id,first_name,last_name,email,avatar_url,created_at,updated_at";
      return next();
    }
  }
  if (inactive) {
    if (
      isB2B &&
      family === "sales-representative-context" &&
      segments.length === 3 &&
      read
    )
      return next();
    forbidden();
  }
  if (restricted) {
    if (!isB2B && family === "manta" && routeSegments[2] === "documents") {
      const documentId = segments[3];
      if (!documentId || routeSegments[3] === "templates" || !read) forbidden();
      const documents = req.scope.resolve<any>("manta_documents", {
        allowUnregistered: true,
      });
      if (!documents) notFound();
      const job = await documents
        .retrieveDocumentJob(documentId)
        .catch(async (error: any) => {
          if (error?.type !== MedusaError.Types.NOT_FOUND) throw error;
          return documents
            .retrieveGeneratedDocument(documentId)
            .catch((legacy: any) => {
              if (legacy?.type !== MedusaError.Types.NOT_FOUND) throw legacy;
              return undefined;
            });
        });
      if (!job || !String(job.owner_scope).startsWith("company:")) notFound();
      await guardCompany(
        req.scope,
        String(job.owner_scope).slice("company:".length),
      );
      return next();
    }
    if (!isB2B) {
      if (family === "users" && routeSegments[2] === "me" && read)
        return next();
      if (referenceReads.has(family) && read) {
        const variantPath =
          family === "products" &&
          routeSegments[3] === "variants" &&
          segments.length <= 5;
        if (segments.length > 3 && !variantPath) forbidden();
        // Native product projections can expand every company's negotiated price lists.
        // References expose catalog identity; company catalog endpoints own effective pricing.
        if (referenceFields[family])
          query.fields =
            referenceFields[variantPath ? "product-variants" : family];
        return next();
      }
      if (family === "notifications" && read && !id)
        return res.json({ notifications: [], count: 0, offset: 0, limit: 20 });
      forbidden();
    }
    if (ownPluginReads.has(family) && read) return next();
    if (
      family === "sales-representatives" &&
      id === actor.actor_id &&
      segments.length === 4 &&
      read
    )
      return next();
    if (family === "settings" && routeSegments[3] === "commerce" && read)
      return next();
    if (!scopedFamilies.has(family)) forbidden();
    if (
      (family === "company-groups" && !read) ||
      (!read && family === "buyers")
    )
      forbidden();
    if (
      routeSegments.some((part) =>
        ["sales-representatives", "groups", "company-groups"].includes(part),
      ) &&
      !read
    )
      forbidden();
    // Linking an arbitrary existing Customer would create access to their shared identity.
    if (
      !read &&
      family === "companies" &&
      routeSegments[4] === "buyers" &&
      req.method === "POST"
    ) {
      await guardCustomer(req.scope, (req.body as any)?.customer_id);
    }
  }
  if (isB2B && (selection.user_ids !== undefined || selection.unassigned)) {
    await guardResource(req, family, id);
    const body = req.body as Record<string, any> | undefined;
    if (!read && typeof body?.company_id === "string")
      await guardCompany(req.scope, body.company_id);
    if (!read && typeof body?.order_id === "string")
      await guardOrder(req.scope, body.order_id);
  }
  return next();
}

export default defineMiddlewares({
  routes: [
    {
      matcher: "/admin/*",
      middlewares: [
        authenticate("user", ["session", "bearer", "api-key"]),
        salesPortfolioGuard,
      ],
    },
    // Reuse existing native policies when the application enables them. These
    // checks create no roles and grant no permission; portfolio scope is additive.
    {
      matcher: "/admin/b2b/sales-representatives",
      method: ["GET"],
      middlewares: [authorizeAdmin({ resource: "user", operation: "read" })],
    },
    {
      matcher: "/admin/b2b/sales-representatives",
      method: ["POST"],
      middlewares: [authorizeAdmin({ resource: "user", operation: "update" })],
    },
    {
      matcher: "/admin/b2b/sales-representatives/:user_id",
      method: ["POST"],
      middlewares: [authorizeAdmin({ resource: "user", operation: "update" })],
    },
    {
      matcher: "/admin/b2b/sales-representatives/:user_id",
      method: ["GET"],
      middlewares: [
        async (
          req: MedusaRequest,
          res: MedusaResponse,
          next: MedusaNextFunction,
        ) => {
          if (req.params.user_id === (req as any).auth_context?.actor_id)
            return next();
          return authorizeAdmin({ resource: "user", operation: "read" })(
            req,
            res,
            next,
          );
        },
      ],
    },
    {
      matcher: "/admin/b2b/sales-representative-settings",
      method: ["GET"],
      middlewares: [authorizeAdmin({ resource: "store", operation: "read" })],
    },
    {
      matcher: "/admin/b2b/sales-representative-settings",
      method: ["POST"],
      middlewares: [authorizeAdmin({ resource: "store", operation: "update" })],
    },
    {
      matcher: "/admin/b2b/sales-representative-reports",
      method: ["GET"],
      middlewares: [
        authorizeAdmin([
          { resource: "order", operation: "read" },
          { resource: "b2b_company", operation: "read" },
        ]),
      ],
    },
    ...(["companies", "company-groups"] as const).flatMap((family) => {
      const resource =
        family === "companies" ? "b2b_company" : "b2b_company_group";
      const key = family === "companies" ? "company_id" : "group_id";
      const matcher = `/admin/b2b/${family}/:${key}/sales-representatives`;
      return [
        {
          matcher,
          method: ["GET" as const],
          middlewares: [authorizeAdmin({ resource, operation: "read" })],
        },
        {
          matcher,
          method: ["POST" as const],
          middlewares: [authorizeAdmin({ resource, operation: "update" })],
        },
        {
          matcher: `${matcher}/:user_id`,
          method: ["DELETE" as const],
          middlewares: [authorizeAdmin({ resource, operation: "update" })],
        },
      ];
    }),
  ],
});

import { storeCompanyId } from "../extensions/store-company";
import { authenticate } from "@medusajs/framework/http";
import type {
  MedusaRequest,
  MedusaResponse,
  MiddlewareRoute,
} from "@medusajs/framework/http";
import { MedusaError, Modules } from "@medusajs/framework/utils";
import { storeProductRoutesMiddlewares } from "@medusajs/medusa/api/store/products/middlewares";
import { storeProductVariantRoutesMiddlewares } from "@medusajs/medusa/api/store/product-variants/middlewares";
import { GET as listProducts } from "@medusajs/medusa/api/store/products/route";
import { GET as retrieveProduct } from "@medusajs/medusa/api/store/products/[id]/route";
import { GET as listVariants } from "@medusajs/medusa/api/store/product-variants/route";
import { GET as retrieveVariant } from "@medusajs/medusa/api/store/product-variants/[id]/route";
import { requireCompany, requireCart, fail } from "./context";
import { commercialAttributes } from "./extension-runtime";
import {
  getCompanyCommercialContext,
  withoutPersonalGroups,
} from "./commercial-context";

const catalogContext = Symbol("companyCatalogContext");
type CatalogRequest = MedusaRequest & {
  [catalogContext]?: {
    companyId: string;
    currencyCode: string;
    salesChannelId: string;
  };
};
/** Read only the context established by the Company/Buyer catalogue boundary. */
export function requireCompanyCatalogContext(req: CatalogRequest) {
  const context = req[catalogContext];
  if (!context) fail("Company catalog context is required");
  return context;
}

const invalid = (message: string): never => {
  throw new MedusaError(MedusaError.Types.INVALID_DATA, message);
};

export async function authorizeCompanyCatalog(
  req: CatalogRequest,
  res: MedusaResponse,
  next: () => void,
) {
  const actor = (req as any).auth_context?.actor_id;
  const company = await requireCompany(req.scope, storeCompanyId(req), actor, "catalog.read");
  const allowed = (req as any).publishable_key_context?.sales_channel_ids as
    | string[]
    | undefined;
  if (!allowed?.length) fail("A scoped storefront key is required");
  const requested = req.query.sales_channel_id;
  const channels =
    requested === undefined
      ? allowed
      : Array.isArray(requested)
        ? requested
        : [requested];
  if (
    channels.some(
      (channel) => typeof channel !== "string" || !allowed.includes(channel),
    )
  )
    invalid("Sales channel not available");
  if (channels.length !== 1)
    invalid(
      "Choose sales_channel_id when the storefront key covers multiple channels",
    );
  const regionId = req.query.region_id;
  if (typeof regionId !== "string" || !regionId)
    invalid("region_id is required");
  const region = await req.scope
    .resolve(Modules.REGION)
    .retrieveRegion(regionId as string);
  if (region.currency_code !== company.currency_code)
    invalid("Company currency and region differ");
  if (req.query.cart_id !== undefined) {
    if (typeof req.query.cart_id !== "string") invalid("Invalid cart_id");
    const cart = await requireCart(
      req.scope,
      company.id,
      req.query.cart_id as string,
      actor,
    );
    if (cart.region_id !== regionId || cart.sales_channel_id !== channels[0])
      invalid("Company cart and catalog context differ");
  }
  req[catalogContext] = {
    companyId: company.id,
    currencyCode: company.currency_code,
    salesChannelId: channels[0] as string,
  };
  // Native detail middleware and controllers use :id. Keep the public Company's route names.
  const resourceId = req.params.product_id ?? req.params.variant_id;
  if (resourceId) req.params.id = resourceId;
  res.setHeader("Cache-Control", "private, no-store");
  next();
}

/** Run after native normalization, which would otherwise restore personal groups. */
export async function setCompanyCatalogPricing(
  req: CatalogRequest,
  _res: MedusaResponse,
  next: () => void,
) {
  const context = req[catalogContext];
  if (!context) fail("Company catalog context is required");
  const native = (req as any).pricingContext;
  if (native) {
    if (native.currency_code !== context.currencyCode)
      invalid("Company currency and region differ");
    const trustedContext = {
      ...native,
      ...(await getCompanyCommercialContext(req.scope, context.companyId)),
      sales_channel_id: context.salesChannelId,
      customer: withoutPersonalGroups(native.customer),
    };
    const attributes = await commercialAttributes(
      req.scope,
      "pricing",
      trustedContext,
      native.customer,
    );
    (req as any).pricingContext = { ...attributes, ...trustedContext };
  }
  next();
}

export const companyCatalogMiddlewares: MiddlewareRoute[] = [
  ...storeProductRoutesMiddlewares,
  ...storeProductVariantRoutesMiddlewares,
].map((route) => {
  const product = String(route.matcher).startsWith("/store/products");
  const suffix = String(route.matcher).replace(
    product ? "/store/products" : "/store/product-variants",
    "",
  );
  return {
    ...route,
    matcher: `/store/b2b/${product ? "products" : "product-variants"}${suffix.replace(":id", product ? ":product_id" : ":variant_id")}`,
    middlewares: [
      authenticate("customer", ["session", "bearer"]),
      authorizeCompanyCatalog,
      ...(route.middlewares ?? []),
      setCompanyCatalogPricing,
    ],
  };
});

export const listCompanyProducts = listProducts;
export const listCompanyVariants = listVariants;

// Express restores params at each route layer. Alias again at the controller
// boundary, rather than relying on the alias set during earlier middleware.
function catalogDetailId(
  req: MedusaRequest,
  param: "product_id" | "variant_id",
) {
  const resourceId = req.params[param];
  if (!resourceId) invalid(`Missing ${param}`);
  req.params.id = resourceId;
  req.filterableFields.id = resourceId;
}
export async function retrieveCompanyProduct(
  req: MedusaRequest,
  res: MedusaResponse,
) {
  catalogDetailId(req, "product_id");
  return retrieveProduct(req as any, res);
}
export async function retrieveCompanyVariant(
  req: MedusaRequest,
  res: MedusaResponse,
) {
  catalogDetailId(req, "variant_id");
  return retrieveVariant(req as any, res);
}

import fs from "node:fs";
import path from "node:path";
import {
  MedusaError,
  ContainerRegistrationKeys,
  QueryContext,
} from "@medusajs/framework/utils";
import {
  requireCompany,
  getCart,
  getCompanyCommercialContext,
} from "@mantajs/core/workflows";
import { normalizeStorePath } from "@mantajs/core/lib/policy";
import { resolvePurchaseMode } from "./purchase-mode";
export const profile = JSON.parse(
  fs.readFileSync(path.join(process.cwd(), "starter.json"), "utf8"),
);
export function fixture() {
  return JSON.parse(
    fs.readFileSync(
      process.env.DEMO_FIXTURE_PATH || path.join(process.cwd(), ".demo.json"),
      "utf8",
    ),
  );
}
function deny(message = "This purchase context is not available"): never {
  throw new MedusaError(MedusaError.Types.FORBIDDEN, message);
}
export async function contexts(req: any) {
  const actor = req.auth_context?.actor_id;
  const f = fixture();
  const svc = req.scope.resolve("b2b_core");
  // Include inactive memberships to prevent a revoked professional account silently becoming personal.
  const memberships = actor
    ? await svc.listBuyers({ customer_id: actor }, { take: null })
    : [];
  const companies: (Record<string, any> & {
    id: string;
    approved: boolean;
    professional: boolean;
    sales_channel_id: string;
  })[] = [];
  for (const m of memberships) {
    const c = await svc.retrieveCompany(m.company_id).catch(() => null);
    if (!c) continue;
    const groups = await svc.getCompanyGroupIds(c.id);
    const professional =
      profile.professional && groups.includes(f.professional_group_id);
    companies.push({
      ...c,
      approved:
        m.active &&
        c.status === "active" &&
        (!profile.private || professional) &&
        (!profile.automatic || professional),
      professional,
      sales_channel_id: professional
        ? f.professional_channel_id
        : f.sales_channel_id,
    });
  }
  return { companies, mode: resolvePurchaseMode(profile, companies, null) };
}
export async function starterPolicy(req: any, res: any, next: any) {
  res.setHeader("Cache-Control", "private, no-store");
  const p = normalizeStorePath(req.originalUrl).replace(
    /\/[^/]+/g,
    (segment) =>
      /^\/(store|b2b|me|companies|products|product-variants|collections|categories|product-categories|carts|orders|payment-collections|shipping-options|line-items|complete|payment-sessions|quotes|propositions)$/i.test(
        segment,
      )
        ? segment.toLowerCase()
        : segment,
  );
  const f = fixture();
  if (
    req.method === "POST" &&
    p === "/store/b2b/me/companies" &&
    !profile.self_registration
  )
    deny("Company opening is managed by the merchant");
  if (/^\/store\/(?:customers|b2b\/me|starter)(?:\/|$)/.test(p)) return next();
  const catalog =
    /\/products(?:\/|$)|\/product-variants(?:\/|$)|\/collections(?:\/|$)|\/categories(?:\/|$)|\/product-categories(?:\/|$)/.test(
      p,
    );
  const commerce =
    catalog ||
    /\/carts(?:\/|$)|\/orders(?:\/|$)|\/payment-collections(?:\/|$)|\/shipping-options(?:\/|$)|\/(?:quotes|propositions)(?:\/|$)/.test(
      p,
    );
  if (!commerce) return next();
  const { companies, mode } = await contexts(req);
  const companyId = p.match(/^\/store\/b2b\/companies\/([^/]+)/)?.[1];
  let channel = f.sales_channel_id;
  if (companyId) {
    await requireCompany(req.scope, companyId, req.auth_context?.actor_id);
    const c = companies.find((c: any) => c.id === companyId && c.approved);
    if (!c) deny();
    channel = c.sales_channel_id;
  } else if (profile.private || (profile.automatic && mode !== "personal"))
    deny("Use your company purchase context");
  if (catalog) {
    const requested = req.query.sales_channel_id;
    if (requested !== undefined && requested !== channel)
      deny("Channel not available in this purchase context");
    req.query.sales_channel_id = channel;
    // Native validators may already have normalized fields; constrain both representations.
    if (req.filterableFields) req.filterableFields.sales_channel_id = channel;
    req.query.region_id ??= f.region_id;
  }
  if (req.method === "POST" && /\/carts$/.test(p)) {
    if (req.body?.sales_channel_id && req.body.sales_channel_id !== channel)
      deny("Channel not available in this purchase context");
    req.body = {
      ...req.body,
      sales_channel_id: channel,
      region_id: req.body?.region_id || f.region_id,
    };
  }
  const cartId =
    p.match(/\/carts\/([^/]+)/)?.[1] || req.body?.cart_id || req.query?.cart_id;
  const currentCart = cartId ? await getCart(req.scope, cartId) : undefined;
  if (currentCart) {
    const cart = currentCart;
    if (cart.sales_channel_id !== channel) deny("Cart channel does not match");
  }
  // Price-list eligibility is checked at the mutation boundary, not trusted from the browser.
  if (
    companyId &&
    profile.professional &&
    companies.find((c: any) => c.id === companyId)?.professional &&
    req.method === "POST" &&
    (/\/line-items(?:\/[^/]+)?$/.test(p) ||
      /\/(?:complete|payment-sessions)$/.test(p))
  ) {
    const ctx = await getCompanyCommercialContext(req.scope, companyId);
    const lineId = p.match(/\/line-items\/([^/]+)$/)?.[1];
    const wanted = /\/line-items$/.test(p)
      ? [{ variant_id: req.body?.variant_id, quantity: req.body?.quantity }]
      : (currentCart?.items || []).map((item: any) => ({
          variant_id: item.variant_id,
          quantity: lineId === item.id ? req.body?.quantity : item.quantity,
        }));
    for (const item of wanted) {
      const { data } = await req.scope
        .resolve(ContainerRegistrationKeys.QUERY)
        .graph({
          entity: "product_variant",
          fields: ["id", "calculated_price.*"],
          filters: { id: item.variant_id },
          context: {
            calculated_price: QueryContext({
              ...ctx,
              sales_channel_id: channel,
              currency_code: "eur",
              region_id: f.region_id,
              quantity: item.quantity || 1,
            }),
          },
        });
      if (!data[0]?.calculated_price?.is_calculated_price_price_list)
        deny("No professional price for this variant");
    }
  }
  return next();
}

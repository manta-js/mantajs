import type {
  MedusaRequest,
  MedusaResponse,
  MedusaNextFunction,
} from "@medusajs/framework/http";
import type { MedusaContainer } from "@medusajs/framework/types";
import {
  ContainerRegistrationKeys,
  MedusaError,
  Modules,
} from "@medusajs/framework/utils";
import { raw } from "@medusajs/framework/mikro-orm/core";
import {
  notFound,
  segmentedResourceId,
  segmentsAfter,
} from "./native-segmentation";
import { getCreateCompanyRules } from "./audiences";

/**
 * Server-side segmentation of native price lists and promotions.
 *
 * The audience is read from the native rules managed by the audience API
 * (company_audience, commerce_type; legacy company_id/company_group_ids). A rule on a Company or a
 * Company group makes the resource B2B only. Without one, commerce_type
 * decides; without commerce_type the resource serves both channels and is
 * listed on both prefixes.
 *
 * Resource IDs, actions and sub-resources follow the lists: the native prefix
 * reaches B2C audiences, /admin/b2b reaches B2B audiences. Managed rules only
 * change through B2B creation or the audience API, which stays open on the B2B prefix.
 * New resources are created for the channel of their prefix.
 */

const companyAttributes = `'company_id', 'company_group_ids', 'company_audience'`;

function priceListRule(alias: string, condition: string) {
  return `exists (
    select 1 from price_list_rule rule
    where rule.price_list_id = ${alias}.id
      and rule.deleted_at is null
      and ${condition}
  )`;
}

/** Native price list rules store a JSON array of values. */
function priceListServes(alias: string, channel: "b2c" | "b2b") {
  return `(not ${priceListRule(alias, `rule.attribute = 'commerce_type'`)}
    or ${priceListRule(
      alias,
      `rule.attribute = 'commerce_type' and rule.value::text like '%"${channel}"%'`,
    )})`;
}

function promotionRule(alias: string, condition: string) {
  return `exists (
    select 1 from promotion_promotion_rule link
    join promotion_rule rule on rule.id = link.promotion_rule_id
    where link.promotion_id = ${alias}.id
      and rule.deleted_at is null
      and ${condition}
  )`;
}

function promotionServes(alias: string, channel: "b2c" | "b2b") {
  return `(not ${promotionRule(alias, `rule.attribute = 'commerce_type'`)}
    or ${promotionRule(
      alias,
      `rule.attribute = 'commerce_type' and exists (
        select 1 from promotion_rule_value value
        where value.promotion_rule_id = rule.id
          and value.deleted_at is null
          and value.value = '${channel}'
      )`,
    )})`;
}

const filter = (sql: (alias: string) => string) => ({
  [raw(sql).toString()]: [],
});

export const b2cPriceListFilter = () =>
  filter(
    (alias) =>
      `(not ${priceListRule(alias, `rule.attribute in (${companyAttributes})`)}
      and ${priceListServes(alias, "b2c")})`,
  );

export const b2bPriceListFilter = () =>
  filter(
    (alias) =>
      `(${priceListRule(alias, `rule.attribute in (${companyAttributes})`)}
      or ${priceListServes(alias, "b2b")})`,
  );

export const b2cPromotionFilter = () =>
  filter(
    (alias) =>
      `(not ${promotionRule(alias, `rule.attribute in (${companyAttributes})`)}
      and ${promotionServes(alias, "b2c")})`,
  );

export const b2bPromotionFilter = () =>
  filter(
    (alias) =>
      `(${promotionRule(alias, `rule.attribute in (${companyAttributes})`)}
      or ${promotionServes(alias, "b2b")})`,
  );

function restrictList(segment: () => Record<string, unknown>) {
  return (req: MedusaRequest, res: MedusaResponse, next: MedusaNextFunction) => {
    res.setHeader("Cache-Control", "private, no-store");
    req.filterableFields = { ...(req.filterableFields ?? {}), ...segment() };
    return next();
  };
}

export const restrictNativePriceListList = restrictList(b2cPriceListFilter);
export const restrictB2BPriceListList = restrictList(b2bPriceListFilter);
export const restrictNativePromotionList = restrictList(b2cPromotionFilter);
export const restrictB2BPromotionList = restrictList(b2bPromotionFilter);

async function serves(
  scope: MedusaContainer,
  entity: "price_list" | "promotion",
  id: string,
  segment: () => Record<string, unknown>,
) {
  const { data } = await scope.resolve(ContainerRegistrationKeys.QUERY).graph({
    entity,
    fields: ["id"],
    filters: { id, ...segment() },
  });
  return data.some((row: { id: string }) => row.id === id);
}

function guardResource(
  prefix: RegExp,
  entity: "price_list" | "promotion",
  segment: () => Record<string, unknown>,
  message: (id: string) => string,
  { collections = [] as string[], open = [] as string[], allowRuleDefaults = false } = {},
) {
  return async (
    req: MedusaRequest,
    _res: MedusaResponse,
    next: MedusaNextFunction,
  ) => {
    const id = segmentedResourceId(req.originalUrl, prefix, collections);
    const parts = segmentsAfter(req.originalUrl, prefix);
    const sub = parts?.[1]?.toLowerCase();
    // The Medusa SDK reads rule defaults at /promotions/null/:rule_type.
    if (allowRuleDefaults && req.method === "GET" && id === "null" && parts?.length === 2 &&
        ["rules", "buy-rules", "target-rules"].includes(sub!))
      return next();
    if (id && !(sub && open.includes(sub)) && !(await serves(req.scope, entity, id, segment)))
      throw notFound(message(id));
    return next();
  };
}

export const nativePriceListResourceMatcher = /^\/admin\/price-lists\/[^/]+/i;
export const b2bPriceListResourceMatcher = /^\/admin\/b2b\/price-lists\/[^/]+/i;
export const nativePromotionResourceMatcher = /^\/admin\/promotions\/[^/]+/i;
export const b2bPromotionResourceMatcher = /^\/admin\/b2b\/promotions\/[^/]+/i;
const promotionCollections = ["rule-attribute-options", "rule-value-options"];

export const guardNativePriceList = guardResource(
  /^\/admin\/price-lists\//i,
  "price_list",
  b2cPriceListFilter,
  (id) => `Price list with id: ${id} was not found`,
);
export const guardB2BPriceList = guardResource(
  /^\/admin\/b2b\/price-lists\//i,
  "price_list",
  b2bPriceListFilter,
  () => "B2B price list not found",
  { open: ["audience"] },
);
export const guardNativePromotion = guardResource(
  /^\/admin\/promotions\//i,
  "promotion",
  b2cPromotionFilter,
  (id) => `Promotion with id: ${id} was not found`,
  { collections: promotionCollections, allowRuleDefaults: true },
);
export const guardB2BPromotion = guardResource(
  /^\/admin\/b2b\/promotions\//i,
  "promotion",
  b2bPromotionFilter,
  () => "B2B promotion not found",
  { collections: promotionCollections, open: ["audience"], allowRuleDefaults: true },
);

const managedAttributes = ["company_id", "company_group_ids", "company_audience", "commerce_type"];
const managedRule = () =>
  new MedusaError(
    MedusaError.Types.INVALID_DATA,
    "Set company_id, company_group_ids and company_audience through B2B creation or the audience API. Set commerce_type through the audience API",
  );

/**
 * Runs after native body validation. A creation targets the channel of its
 * prefix: b2c on the native routes, b2b on /admin/b2b. Updates never add a
 * channel, so a legacy resource without commerce_type stays shared until the
 * audience API retargets it. A native rules update replaces the whole set:
 * managed rules are carried over.
 */
function priceListRules(channel: "b2c" | "b2b") {
  return async (
    req: MedusaRequest,
    _res: MedusaResponse,
    next: MedusaNextFunction,
  ) => {
    const body = (req.validatedBody ?? {}) as {
      rules?: Record<string, string[]>;
      additional_data?: Record<string, unknown>;
    };
    const id = req.params?.id;
    if (!id && Object.keys(body.rules ?? {}).some((key) => managedAttributes.includes(key)))
      throw managedRule();
    if (channel === "b2b" && Object.keys(body.rules ?? {}).some((key) => key === "customer.groups.id"))
      throw new MedusaError(MedusaError.Types.INVALID_DATA, "Use Company groups for business purchases");
    if (!id) {
      const companies = channel === "b2b" ? await getCreateCompanyRules(req) : {};
      if (channel === "b2b") delete body.additional_data;
      body.rules = { ...body.rules, ...companies, commerce_type: [channel] };
    }
    if (id && body.rules) {
      const list = await req.scope
        .resolve(Modules.PRICING)
        .retrievePriceList(id, { relations: ["price_list_rules"] });
      const managed = new Map((list.price_list_rules ?? [])
        .filter((rule: any) => managedAttributes.includes(rule.attribute))
        .map((rule: any) => [rule.attribute, rule.value]));
      const normalized = (values: unknown) => Array.isArray(values)
        ? JSON.stringify([...new Set(values)].sort()) : undefined;
      for (const attribute of Object.keys(body.rules).filter((key) => managedAttributes.includes(key))) {
        if (!managed.has(attribute) || normalized(body.rules[attribute]) !== normalized(managed.get(attribute)))
          throw managedRule();
      }
      for (const [attribute, values] of managed)
        body.rules[attribute as string] = values as string[];
    }
    return next();
  };
}

export const nativePriceListRules = priceListRules("b2c");
export const b2bPriceListRules = priceListRules("b2b");

type PromotionRule = { attribute?: string; operator?: string; values?: unknown };

function promotionRules(channel: "b2c" | "b2b") {
  return async (
    req: MedusaRequest,
    _res: MedusaResponse,
    next: MedusaNextFunction,
  ) => {
    const body = (req.validatedBody ?? {}) as { rules?: PromotionRule[]; additional_data?: Record<string, unknown> };
    if ((body.rules ?? []).some((rule) => managedAttributes.includes(rule.attribute!)))
      throw managedRule();
    if (channel === "b2b" && (body.rules ?? []).some((rule) => rule.attribute === "customer.groups.id"))
      throw new MedusaError(MedusaError.Types.INVALID_DATA, "Use Company groups for business purchases");
    if (!req.params?.id) {
      const companies = channel === "b2b" ? await getCreateCompanyRules(req) : {};
      if (channel === "b2b" && body.additional_data)
        delete body.additional_data.b2b_audience;
      body.rules = [
        ...(body.rules ?? []),
        ...Object.entries(companies).map(([attribute, values]) => ({
          attribute, operator: "in", values,
        })),
        { attribute: "commerce_type", operator: "in", values: [channel] },
      ];
    }
    return next();
  };
}

export const nativePromotionRules = promotionRules("b2c");
export const b2bPromotionRules = promotionRules("b2b");

/** Native batches may only mutate rules attached to this promotion and rule type. */
export async function guardPromotionRuleBatch(
  req: MedusaRequest,
  _res: MedusaResponse,
  next: MedusaNextFunction,
) {
  const body = (req.validatedBody ?? {}) as {
    create?: PromotionRule[];
    update?: (PromotionRule & { id: string })[];
    delete?: string[];
  };
  if (/^\/admin\/b2b\//i.test(req.originalUrl ?? "") &&
      [...(body.create ?? []), ...(body.update ?? [])].some((rule) => rule.attribute === "customer.groups.id"))
    throw new MedusaError(MedusaError.Types.INVALID_DATA, "Use Company groups for business purchases");
  if (
    [...(body.create ?? []), ...(body.update ?? [])].some((rule) =>
      managedAttributes.includes(rule.attribute!),
    )
  )
    throw managedRule();
  const targeted = [
    ...(body.update ?? []).map((rule) => rule.id),
    ...(body.delete ?? []),
  ];
  if (!targeted.length) return next();
  const type = /\/(target-rules|buy-rules)\/batch\/?(?:\?|$)/.exec((req.originalUrl ?? "").toLowerCase())?.[1];
  const relation = type === "target-rules" ? "application_method.target_rules"
    : type === "buy-rules" ? "application_method.buy_rules" : "rules";
  const query = req.scope.resolve(ContainerRegistrationKeys.QUERY);
  const { data } = await query.graph({
    entity: "promotion",
    fields: ["id", "application_method.id", `${relation}.id`, `${relation}.attribute`],
    filters: { id: req.params.id },
  });
  const rules = type === "target-rules" ? data[0]?.application_method?.target_rules
    : type === "buy-rules" ? data[0]?.application_method?.buy_rules : data[0]?.rules;
  const owned = new Set((rules ?? []).map((rule: any) => rule.id));
  if (data.length !== 1 || data[0].id !== req.params.id || targeted.some((id) => !owned.has(id)))
    throw new MedusaError(MedusaError.Types.INVALID_DATA, "Rule IDs must belong to this promotion and rule type");
  const managed = new Set(
    (rules ?? [])
      .filter((rule: any) => managedAttributes.includes(rule.attribute))
      .map((rule: any) => rule.id),
  );
  if (targeted.some((id) => managed.has(id))) throw managedRule();
  // The actual native graph strips cyclic inverse relations when queried as
  // Promotion -> Method -> Rule -> Method/Promotion. Fetch owners from the Rule
  // root instead; missing inverse collections must never imply exclusivity.
  const ids = [...new Set(targeted)];
  const { data: inverse } = await query.graph({
    entity: "promotion_rule",
    fields: ["id", "attribute", "promotions.id", "method_target_rules.id", "method_buy_rules.id"],
    filters: { id: ids },
  });
  const inverseById = new Map(inverse.map((rule: any) => [rule.id, rule]));
  const invalidOwner = () => new MedusaError(MedusaError.Types.INVALID_DATA,
    "Shared rules cannot be modified or deleted through a promotion; each rule must have one exclusive owner and type");
  if (inverse.length !== ids.length || inverseById.size !== ids.length || inverse.some((rule: any) => !ids.includes(rule.id)))
    throw invalidOwner();
  const ownerId = type ? data[0]?.application_method?.id : req.params.id;
  for (const id of ids) {
    const rule: any = inverseById.get(id);
    const member = (rules ?? []).find((rule: any) => rule.id === id);
    if (!rule || rule.attribute !== member?.attribute ||
        ![rule.promotions, rule.method_target_rules, rule.method_buy_rules].every(Array.isArray))
      throw invalidOwner();
    const links = [
      ...rule.promotions.map((owner: any) => ({ type: "rules", id: owner?.id })),
      ...rule.method_target_rules.map((method: any) => ({ type: "target-rules", id: method?.id })),
      ...rule.method_buy_rules.map((method: any) => ({ type: "buy-rules", id: method?.id })),
    ];
    if (!ownerId || links.length !== 1 || links[0].id !== ownerId || links[0].type !== (type ?? "rules"))
      throw invalidOwner();
  }
  return next();
}

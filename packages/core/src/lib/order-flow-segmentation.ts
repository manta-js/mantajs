import { salesCompanySql } from "../sales-scope";
import type {
  MedusaRequest,
  MedusaResponse,
  MedusaNextFunction,
} from "@medusajs/framework/http";
import type { MedusaContainer } from "@medusajs/framework/types";
import { ContainerRegistrationKeys } from "@medusajs/framework/utils";
import { raw } from "@medusajs/framework/mikro-orm/core";
import { companyPlacementOrder } from "./order-segmentation";
import {
  companyOriginOrderId,
  notFound,
  segmentedResourceId,
} from "./native-segmentation";

/**
 * Server-side segmentation of the native order flows: returns, claims,
 * exchanges, order changes, payments, payment collections and fulfillments.
 *
 * A record belongs to the B2B segment when one of its orders carries a Company
 * attribution. Native routes serve the other records; /admin/b2b/<family>
 * reuses the native handlers for Company records only. Collection creations
 * that name an order (`order_id`) follow the same rule. Records without any
 * order, such as cart payment collections, stay native.
 *
 * Company Drafts are written through /admin/b2b/draft-orders only, where the
 * Draft validators apply. On the B2B flow prefix, reads still reach the
 * records of an attributed Draft; creations and record writes require an
 * attributed confirmed order.
 */

/**
 * SQL expression listing the orders behind a payment collection id.
 *
 * Claims and exchanges confirm through createOrUpdateOrderPaymentCollectionWorkflow,
 * which links the collection to the order itself: order_payment_collection covers
 * every order flow. The claim and exchange payment collection link definitions
 * are not registered by Medusa, so their tables are not provisioned.
 */
const paymentCollectionOrders = (collection: string) => `
  select opc.order_id from order_payment_collection opc
    where opc.payment_collection_id = ${collection} and opc.deleted_at is null`;

const fulfillmentOrders = (fulfillment: string) => `
  select ofl.order_id from order_fulfillment ofl
    where ofl.fulfillment_id = ${fulfillment} and ofl.deleted_at is null
  union select rtn.order_id from return_fulfillment rf
    join "return" rtn on rtn.id = rf.return_id
    where rf.fulfillment_id = ${fulfillment} and rf.deleted_at is null`;

const direct = (alias: string) => `select ${alias}.order_id`;

export const orderFlows = {
  returns: { table: `"return"`, orders: direct },
  claims: { table: "order_claim", orders: direct },
  exchanges: { table: "order_exchange", orders: direct },
  "order-changes": { table: "order_change", orders: direct },
  payments: {
    table: "payment",
    orders: (alias: string) =>
      paymentCollectionOrders(`${alias}.payment_collection_id`),
  },
  "payment-collections": {
    table: "payment_collection",
    orders: (alias: string) => paymentCollectionOrders(`${alias}.id`),
  },
  fulfillments: {
    table: "fulfillment",
    orders: (alias: string) => fulfillmentOrders(`${alias}.id`),
  },
} as const;

export type OrderFlow = keyof typeof orderFlows;
const flowNames = Object.keys(orderFlows).join("|");

/** Collection routes that are not record IDs. */
const collections = ["payment-providers"];

/**
 * SQL predicate: the record behind `alias` belongs to an attributed Company
 * order. `confirmedOnly` excludes Company Drafts.
 */
export function companyFlowPredicate(
  flow: OrderFlow,
  alias: string,
  confirmedOnly = false,
) {
  const confirmed = confirmedOnly
    ? `
        and exists (
          select 1 from "order" ctx_order
          where ctx_order.id = ctx.order_id and ctx_order.is_draft_order = false
        )`
    : "";
  return `exists (
      select 1 from b2b_order_context ctx
      where ctx.deleted_at is null
        and ctx.order_id in (${orderFlows[flow].orders(alias)})${confirmed}
    )`;
}

/**
 * SQL predicate: the record behind `alias` belongs to a Company order,
 * attributed or carrying a live Company placement. Native routes exclude these records.
 */
export function companyOriginFlowPredicate(flow: OrderFlow, alias: string) {
  return `(${companyFlowPredicate(flow, alias)} or exists (
      select 1 from "order" flow_order
      where flow_order.id in (${orderFlows[flow].orders(alias)})
        and ${companyPlacementOrder("flow_order")}
    ))`;
}

const segmentPredicate = (
  flow: OrderFlow,
  segment: "personal" | "company",
  alias: string,
) =>
  segment === "personal"
    ? `not ${companyOriginFlowPredicate(flow, alias)}`
    : companyFlowPredicate(flow, alias);

/**
 * Raw list filter for a flow. Create at the database call boundary; never
 * persist the raw key in workflow input.
 */
export function orderFlowFilter(
  flow: OrderFlow,
  segment: "personal" | "company",
) {
  const predicate = raw((alias) => segmentPredicate(flow, segment, alias));
  return { [predicate.toString()]: [] };
}

async function matchesRecord(
  scope: MedusaContainer,
  flow: OrderFlow,
  id: string,
  predicate: string,
) {
  const { rows } = await scope
    .resolve(ContainerRegistrationKeys.PG_CONNECTION)
    .raw(
      `select r.id from ${orderFlows[flow].table} r where r.id = ? and ${predicate}`,
      [id],
    );
  return rows.length > 0;
}

/** SQL lookup: attributed Company order that is not a Draft. */
async function confirmedCompanyOrderId(
  scope: MedusaContainer,
  orderId: string,
) {
  const { rows } = await scope
    .resolve(ContainerRegistrationKeys.PG_CONNECTION)
    .raw(
      `select o.id from "order" o
        where o.id = ? and o.is_draft_order = false
          and exists (
            select 1 from b2b_order_context ctx
            where ctx.deleted_at is null and ctx.order_id = o.id
          )`,
      [orderId],
    );
  return rows.length > 0;
}

const readMethods = new Set(["GET", "HEAD"]);

const nativeFlowPrefix = new RegExp(`^/admin/(${flowNames})/`, "i");
export const nativeOrderFlowResourceMatcher = new RegExp(
  `^/admin/(?:${flowNames})/[^/]+`,
  "i",
);
const b2bFlowPrefix = new RegExp(`^/admin/b2b/(${flowNames})/`, "i");
export const b2bOrderFlowResourceMatcher = new RegExp(
  `^/admin/b2b/(?:${flowNames})/[^/]+`,
  "i",
);

function flowOf(originalUrl: string, prefix: RegExp) {
  const flow = originalUrl.split("?")[0].match(prefix)?.[1]?.toLowerCase();
  const id = segmentedResourceId(originalUrl, prefix, collections);
  return flow && id ? { flow: flow as OrderFlow, id } : undefined;
}

/** Native order flow records stay personal: Company records answer 404. */
export async function guardNativeOrderFlowResource(
  req: MedusaRequest,
  _res: MedusaResponse,
  next: MedusaNextFunction,
) {
  const target = flowOf(req.originalUrl, nativeFlowPrefix);
  if (
    target &&
    (await matchesRecord(
      req.scope,
      target.flow,
      target.id,
      companyOriginFlowPredicate(target.flow, "r"),
    ))
  )
    throw notFound(`Record with id: ${target.id} was not found`);
  return next();
}

/**
 * The B2B prefix reuses native flow handlers for Company records only. Reads
 * also reach the records of an attributed Company Draft; every other method
 * requires an attributed confirmed order.
 */
export async function guardB2BOrderFlowResource(
  req: MedusaRequest,
  _res: MedusaResponse,
  next: MedusaNextFunction,
) {
  const target = flowOf(req.originalUrl, b2bFlowPrefix);
  if (!target) return next();
  const confirmedOnly = !readMethods.has(req.method?.toUpperCase());
  const base = companyFlowPredicate(target.flow, "r", confirmedOnly);
  const selection = salesCompanySql(req.scope, "sales_ctx.company_id");
  const predicate = selection
    ? `${base} and exists (select 1 from b2b_order_context sales_ctx where sales_ctx.deleted_at is null and sales_ctx.order_id in (${orderFlows[target.flow].orders("r")}) and (${selection.sql}))`
    : base;
  const matches = selection
    ? (
        await req.scope
          .resolve(ContainerRegistrationKeys.PG_CONNECTION)
          .raw(
            `select r.id from ${orderFlows[target.flow].table} r where r.id=? and ${predicate}`,
            [target.id, ...selection.bindings] as any[],
          )
      ).rows.length > 0
    : await matchesRecord(req.scope, target.flow, target.id, predicate);
  if (!matches) throw notFound("B2B record not found");
  return next();
}

/** Route middleware after native list validation. */
export function restrictOrderFlowList(
  flow: OrderFlow,
  segment: "personal" | "company",
) {
  return async function restrictOrderFlowListMiddleware(
    req: MedusaRequest,
    res: MedusaResponse,
    next: MedusaNextFunction,
  ) {
    res.setHeader("Cache-Control", "private, no-store");
    req.filterableFields = {
      ...(req.filterableFields ?? {}),
      ...orderFlowFilter(flow, segment),
    };
    if (segment === "company") {
      const selection = salesCompanySql(req.scope, "sales_ctx.company_id");
      if (selection) {
        const predicate = raw(
          (alias) =>
            `exists (select 1 from b2b_order_context sales_ctx where sales_ctx.deleted_at is null and sales_ctx.order_id in (${orderFlows[flow].orders(alias)}) and (${selection.sql}))`,
          selection.bindings as any[],
        );
        req.filterableFields[predicate.toString()] = [];
      }
    }
    return next();
  };
}

/**
 * Route middleware after native body validation on creations that name an
 * order: the native prefix refuses Company orders, the B2B prefix requires an
 * attributed confirmed one. Company Drafts answer 404 on both prefixes.
 */
export function guardFlowOrder(segment: "personal" | "company") {
  return async function guardFlowOrderMiddleware(
    req: MedusaRequest,
    _res: MedusaResponse,
    next: MedusaNextFunction,
  ) {
    const orderId = (req.validatedBody as { order_id?: string } | undefined)
      ?.order_id;
    if (segment === "personal") {
      // A Company order pending its attribution is not personal either.
      if (orderId && (await companyOriginOrderId(req.scope, orderId)))
        throw notFound(`Order with id: ${orderId} was not found`);
      return next();
    }
    if (!orderId || !(await confirmedCompanyOrderId(req.scope, orderId)))
      throw notFound("B2B order not found");
    const selection = salesCompanySql(req.scope, "ctx.company_id");
    if (selection) {
      const { rows } = await req.scope
        .resolve(ContainerRegistrationKeys.PG_CONNECTION)
        .raw(
          `select ctx.id from b2b_order_context ctx where ctx.order_id=? and ctx.deleted_at is null and (${selection.sql})`,
          [orderId, ...selection.bindings] as any[],
        );
      if (!rows.length) throw notFound("B2B order not found");
    }
    return next();
  };
}

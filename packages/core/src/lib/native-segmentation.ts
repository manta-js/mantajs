import { companyCustomerRelation } from "./company-customer-relation";
import { currentSalesScope, withSalesFilter } from "../sales-scope";
import type {
  MedusaRequest,
  MedusaResponse,
  MedusaNextFunction,
} from "@medusajs/framework/http";
import type { MedusaContainer } from "@medusajs/framework/types";
import {
  ContainerRegistrationKeys,
  MedusaError,
} from "@medusajs/framework/utils";
import { raw } from "@medusajs/framework/mikro-orm/core";
import { refetchCustomerGroup } from "@medusajs/medusa/api/admin/customer-groups/helpers";
import { refetchCustomer } from "@medusajs/medusa/api/admin/customers/helpers";
import { core } from "./context";
import {
  companyOriginOrder,
  orderAttributionFilter,
  scopedOrderFilters,
  type OrderAttribution,
} from "./order-segmentation";

/**
 * Server-side segmentation of native Admin resources.
 *
 * Native /admin/orders and /admin/draft-orders serve personal orders only.
 * /admin/b2b/orders serves Company orders only. Native /admin/customers serves
 * B2C customers; /admin/b2b/buyers serves customers linked to a Company.
 * The decision only reads the requested path and the database: no header,
 * query parameter or body field can widen it.
 */

/** Path segments after `prefix`; undefined when the prefix does not match. */
export function segmentsAfter(originalUrl: string, prefix: RegExp) {
  const path = originalUrl.split("?")[0];
  const match = path.match(prefix);
  if (!match) return undefined;
  return path.slice(match[0].length).split("/");
}

/**
 * First path segment after `prefix`, ignoring collection routes such as /export.
 * Express matches paths case-insensitively: prefixes carry the `i` flag.
 */
export function segmentedResourceId(
  originalUrl: string,
  prefix: RegExp,
  collections: readonly string[] = ["export"],
) {
  const segment = segmentsAfter(originalUrl, prefix)?.[0];
  if (!segment || collections.includes(segment.toLowerCase())) return undefined;
  return decodeURIComponent(segment);
}

export const notFound = (message: string) =>
  new MedusaError(MedusaError.Types.NOT_FOUND, message);

export async function companyAttribution(
  scope: MedusaContainer,
  orderId: string,
) {
  const [context] = await core(scope).listOrderContexts(
    { order_id: orderId },
    { take: 1 },
  );
  return context;
}

/** Company order, attributed or pending attribution: hidden from native routes. */
export async function companyOriginOrderId(
  scope: MedusaContainer,
  orderId: string,
) {
  const { rows } = await scope
    .resolve(ContainerRegistrationKeys.PG_CONNECTION)
    .raw(
      `select o.id from "order" o where o.id = ? and ${companyOriginOrder("o")}`,
      [orderId],
    );
  return rows.length > 0;
}

// Order edits are addressed by their order id.
const nativeOrderPrefix = /^\/admin\/(?:orders|draft-orders|order-edits)\//i;
export const nativeOrderResourceMatcher =
  /^\/admin\/(?:orders|draft-orders|order-edits)\/(?!export(?:\/|$))[^/]+/i;

/** Native order, draft and order edit resources stay personal: Company IDs,
 * including orders pending their attribution, answer 404. */
export async function guardNativeOrderResource(
  req: MedusaRequest,
  _res: MedusaResponse,
  next: MedusaNextFunction,
) {
  const id = segmentedResourceId(req.originalUrl, nativeOrderPrefix);
  if (id && (await companyOriginOrderId(req.scope, id)))
    throw notFound(`Order with id: ${id} was not found`);
  return next();
}

const b2bOrderPrefix = /^\/admin\/b2b\/(?:orders|order-edits)\//i;
export const b2bOrderResourceMatcher =
  /^\/admin\/b2b\/(?:orders|order-edits)\/(?!export(?:\/|$))[^/]+/i;

const readMethods = new Set(["GET", "HEAD"]);

/**
 * The B2B order prefix reuses native handlers for Company orders only. Like the
 * native order reader, reads also reach attributed Company drafts; every write
 * stays on confirmed orders, so draft writes keep the /admin/b2b/draft-orders
 * validators. Pending, unattributed and personal ids answer 404.
 */
export async function guardB2BOrderResource(
  req: MedusaRequest,
  _res: MedusaResponse,
  next: MedusaNextFunction,
) {
  const id = segmentedResourceId(req.originalUrl, b2bOrderPrefix);
  if (!id) return next();
  if (!(await companyAttribution(req.scope, id)))
    throw notFound("B2B order not found");
  if (readMethods.has(req.method?.toUpperCase())) return next();
  const { data } = await req.scope
    .resolve(ContainerRegistrationKeys.QUERY)
    .graph({
      entity: "order",
      fields: ["id", "is_draft_order"],
      filters: { id },
    });
  if (!data[0] || data[0].is_draft_order) throw notFound("B2B order not found");
  return next();
}

/** Route middleware after native validation: personal drafts only. */
export async function restrictNativeDraftOrderList(
  req: MedusaRequest,
  res: MedusaResponse,
  next: MedusaNextFunction,
) {
  res.setHeader("Cache-Control", "private, no-store");
  req.filterableFields = scopedOrderFilters(
    req.filterableFields ?? {},
    orderAttributionFilter({ type: "personal" }),
  );
  return next();
}

const buyerLink = (alias: string, activeOnly = false) => `exists (
      select 1 from b2b_buyer buyer
      where buyer.customer_id = ${alias}.id and buyer.deleted_at is null${activeOnly ? " and buyer.active = true" : ""}
    )`;

/** B2C directory: no Company association, including pending invitations and
 * revoked memberships. Personal Orders do not put a Buyer back in this list. */
export function b2bCustomerFilter() {
  const predicate = raw(alias => `not ${companyCustomerRelation(alias).sql}`);
  return { [predicate.toString()]: [] };
}

/** A native personal Order may still open its own Customer detail. Directory
 * exclusivity does not turn a valid personal Order's native Customer link into404.
 * Its expanded Orders remain B2C-scoped; Company relations stay in Buyer views. */
function personalCustomerResourceFilter() {
  const predicate = raw(alias => `(not ${buyerLink(alias, true)} or exists (
    select 1 from "order" personal_order where personal_order.customer_id = ${alias}.id
      and personal_order.deleted_at is null and personal_order.is_draft_order = false
      and not ${companyOriginOrder("personal_order")}
  ))`);
  return { [predicate.toString()]: [] };
}

/** Directory/history reads include invitations and inactive memberships. Active
 * access checks continue to use requireCompany or an explicit activeOnly query. */
export function buyerCustomerFilter(activeOnly = false) {
  const predicate = raw(alias => activeOnly ? buyerLink(alias, true) : companyCustomerRelation(alias).sql);
  return { [predicate.toString()]: [] };
}

/** Route middleware after native validation. Search (q) stays top-level. */
export async function restrictNativeCustomerList(
  req: MedusaRequest,
  res: MedusaResponse,
  next: MedusaNextFunction,
) {
  res.setHeader("Cache-Control", "private, no-store");
  req.filterableFields = {
    ...(req.filterableFields ?? {}),
    ...b2bCustomerFilter(),
  };
  return next();
}

/** An id no Customer can carry: the export of an empty B2C segment stays empty. */
const noCustomer = "b2b_no_b2c_customer";
const exportPageSize = 1000;

/**
 * The native export runs in a background workflow whose stored input cannot
 * carry a raw SQL predicate. The B2C segment is resolved now and pinned as ids,
 * page by page with an id cursor and a fresh single-use predicate per page.
 */
export async function restrictNativeCustomerExport(
  req: MedusaRequest,
  res: MedusaResponse,
  next: MedusaNextFunction,
) {
  res.setHeader("Cache-Control", "private, no-store");
  const ids = await b2cCustomerIds(
    req.scope,
    req.filterableFields,
    exportPageSize,
  );
  req.filterableFields = { id: ids.length ? ids : [noCustomer] };
  return next();
}

/** B2C customer ids matching native filters, read with an id cursor. */
export async function b2cCustomerIds(
  scope: MedusaContainer,
  filter: Record<string, any> = {},
  pageSize: number,
) {
  const query = scope.resolve(ContainerRegistrationKeys.QUERY);
  const ids: string[] = [];
  for (;;) {
    const cursor = ids[ids.length - 1];
    const { data } = await query.graph({
      entity: "customer",
      fields: ["id"],
      // Search (q) stays top-level; the cursor joins any native $and.
      filters: {
        ...filter,
        ...b2bCustomerFilter(),
        ...(cursor
          ? { $and: [{ id: { $gt: cursor } }, ...(filter.$and ?? [])] }
          : {}),
      },
      pagination: { skip: 0, take: pageSize, order: { id: "ASC" } },
    });
    ids.push(...data.map((customer: { id: string }) => customer.id));
    if (data.length < pageSize) break;
  }
  return ids;
}

async function matchingCustomerIds(
  scope: MedusaContainer,
  ids: string | string[],
  segment: Record<string, unknown>,
) {
  const { data } = await scope.resolve(ContainerRegistrationKeys.QUERY).graph({
    entity: "customer",
    fields: ["id"],
    filters: { id: ids, ...segment },
  });
  return new Set(data.map((customer: { id: string }) => customer.id));
}

/**
 * Address id of `<customer>/addresses/<address>` paths. Native address handlers
 * select the address by its own id, so the parent check happens here.
 */
export function customerAddressId(originalUrl: string, prefix: RegExp) {
  const [, collection, address] = segmentsAfter(originalUrl, prefix) ?? [];
  if (collection?.toLowerCase() !== "addresses" || !address) return undefined;
  return decodeURIComponent(address);
}

/** True when the live address belongs to the requested customer. */
export async function customerOwnsAddress(
  scope: MedusaContainer,
  customerId: string,
  addressId: string,
) {
  const { data } = await scope.resolve(ContainerRegistrationKeys.QUERY).graph({
    entity: "customer_address",
    fields: ["id"],
    filters: { id: addressId, customer_id: customerId },
  });
  return data.some((address: { id: string }) => address.id === addressId);
}

const nativeCustomerPrefix = /^\/admin\/customers\//i;
export const nativeCustomerResourceMatcher =
  /^\/admin\/customers\/(?!export(?:\/|$))[^/]+/i;

/** Native customer resources stay B2C: Buyer-only customers answer 404.
 * An address answers 404 under any other customer than its own. */
export async function guardNativeCustomerResource(
  req: MedusaRequest,
  _res: MedusaResponse,
  next: MedusaNextFunction,
) {
  const id = segmentedResourceId(req.originalUrl, nativeCustomerPrefix);
  if (!id) return next();
  if (!(await matchingCustomerIds(req.scope, id, personalCustomerResourceFilter())).has(id))
    throw notFound(`Customer with id: ${id} was not found`);
  const addressId = customerAddressId(req.originalUrl, nativeCustomerPrefix);
  if (addressId && !(await customerOwnsAddress(req.scope, id, addressId)))
    throw notFound(`Customer address with id: ${addressId} was not found`);
  return next();
}

const buyerPrefix = /^\/admin\/b2b\/buyers\//i;
export const buyerResourceMatcher = /^\/admin\/b2b\/buyers\/[^/]+/i;

/** The Buyer prefix reuses native customer handlers for linked customers only,
 * and their own addresses only. */
export async function guardBuyerResource(
  req: MedusaRequest,
  _res: MedusaResponse,
  next: MedusaNextFunction,
) {
  const id = segmentedResourceId(req.originalUrl, buyerPrefix);
  if (!id) return next();
  if (
    !(await matchingCustomerIds(req.scope, id, buyerCustomerFilter())).has(id)
  )
    throw notFound("Buyer not found");
  const addressId = customerAddressId(req.originalUrl, buyerPrefix);
  if (addressId && !(await customerOwnsAddress(req.scope, id, addressId)))
    throw notFound("Buyer address not found");
  return next();
}

const memberField = /^customers(?:\.|$)/;

/**
 * Customer group fields split into group fields and member fields. Members are
 * read in a separate query, so the B2C filter never changes the group count,
 * pagination or the groups themselves: a group left without B2C member stays.
 */
export function customerGroupFields(fields: string[] = []) {
  const requested = fields.filter((field) => memberField.test(field));
  if (!requested.length) return { group: fields, members: undefined };
  const group = fields.filter((field) => !memberField.test(field));
  const members = requested
    .map((field) => field.replace(/^customers\.?/, ""))
    .filter(Boolean);
  return {
    group: [...new Set(["id", ...group])],
    members: [...new Set(["id", ...members])],
  };
}

/**
 * Expands the requested member fields with B2C customers only. Customers linked
 * before the B2B segmentation stay members in the database, so they can still
 * be removed, but the SQL filter leaves them out of every read.
 */
export async function withB2CMembers<T extends { id: string }>(
  scope: MedusaContainer,
  groups: T[],
  members?: string[],
) {
  if (!members || !groups.length) return groups;
  const query = scope.resolve(ContainerRegistrationKeys.QUERY);
  const { data: links } = await query.graph({
    entity: "customer_group",
    fields: ["id", "customers.id"],
    filters: { id: groups.map((group) => group.id) },
  });
  const ids = [
    ...new Set<string>(
      links
        .flatMap((group: any) => (group.customers ?? []).map((c: any) => c?.id))
        .filter(Boolean),
    ),
  ];
  // Members are customers: their own orders and groups are scoped in turn.
  const memberFields = customerRelationFields(members);
  const { data: found } = ids.length
    ? await query.graph({
        entity: "customer",
        fields: memberFields.customer,
        filters: { id: ids, ...b2bCustomerFilter() },
      })
    : { data: [] };
  const customers = await withScopedCustomerRelations(
    scope,
    found,
    memberFields,
    {
      type: "personal",
    },
  );
  const byId = new Map(
    customers.map((customer: any) => [customer.id, customer]),
  );
  const membersOf = new Map(
    links.map((group: any) => [
      group.id,
      (group.customers ?? []).map((c: any) => byId.get(c?.id)).filter(Boolean),
    ]),
  );
  return groups.map((group) => ({
    ...group,
    customers: membersOf.get(group.id) ?? [],
  }));
}

const orderField = /^(\*?)orders(?:\.(.*))?$/;
const groupMemberField = /^(\*?)groups\.customers(?:\.(.*))?$/;

/** Relation fields relative to the relation: `*orders` reads every order field. */
function subFields(fields: string[], relation: RegExp) {
  return fields.flatMap((field) => {
    const match = field.match(relation);
    if (!match) return [];
    return [match[1] ? "*" : (match[2] ?? "")].filter(Boolean);
  });
}

/**
 * Customer fields split into the customer query and its commerce relations.
 * Orders and group members are read in separate queries, so the segment never
 * changes the customer count, pagination, identity fields or metadata. A user
 * metadata key named `orders` is part of `metadata` and stays untouched.
 */
export function customerRelationFields(fields: string[] = []) {
  const hasOrders = fields.some((field) => orderField.test(field));
  const hasMembers = fields.some((field) => groupMemberField.test(field));
  if (!hasOrders && !hasMembers) return { customer: fields };
  const customer = fields.filter(
    (field) => !orderField.test(field) && !groupMemberField.test(field),
  );
  return {
    customer: [
      ...new Set(["id", ...customer, ...(hasMembers ? ["groups.id"] : [])]),
    ],
    orders: hasOrders
      ? [...new Set(["id", ...subFields(fields, orderField)])]
      : undefined,
    members: hasMembers
      ? [...new Set(["id", ...subFields(fields, groupMemberField)])]
      : undefined,
  };
}

export type CustomerRelationFields = ReturnType<typeof customerRelationFields>;

/**
 * Expands the requested commerce relations of customers: orders of the given
 * segment (personal on native routes, Company on Buyer routes) and B2C group
 * members. Every other field comes unchanged from the customer query.
 */
export async function withScopedCustomerRelations<T extends { id: string }>(
  scope: MedusaContainer,
  customers: T[],
  fields: CustomerRelationFields,
  attribution: OrderAttribution,
): Promise<T[]> {
  if (currentSalesScope(scope)?.restricted && fields.members)
    throw new MedusaError(
      MedusaError.Types.FORBIDDEN,
      "Customer group member expansions are unavailable in restricted portfolio mode",
    );
  if (!customers.length || (!fields.orders && !fields.members))
    return customers;
  let scoped: any[] = customers;
  if (fields.orders) {
    const requested = fields.orders;
    const { data } = await scope
      .resolve(ContainerRegistrationKeys.QUERY)
      .graph({
        entity: "order",
        fields: [...new Set([...requested, "customer_id"])],
        filters: withSalesFilter(
          scope,
          {
            customer_id: customers.map((customer) => customer.id),
            ...orderAttributionFilter(attribution),
          },
          "order",
        ),
      });
    const keepCustomerId =
      requested.includes("customer_id") || requested.includes("*");
    const ordersOf = new Map<string, any[]>();
    for (const order of data as any[]) {
      const { customer_id, ...rest } = order;
      const list = ordersOf.get(customer_id) ?? [];
      list.push(keepCustomerId ? order : rest);
      ordersOf.set(customer_id, list);
    }
    scoped = scoped.map((customer) => ({
      ...customer,
      orders: ordersOf.get(customer.id) ?? [],
    }));
  }
  if (fields.members) {
    const groups = [
      ...new Map(
        scoped
          .flatMap((customer) => customer.groups ?? [])
          .filter((group: any) => group?.id)
          .map((group: any) => [group.id, { id: group.id as string }]),
      ).values(),
    ];
    const membersOf = new Map(
      (await withB2CMembers(scope, groups, fields.members)).map(
        (group: any) => [group.id, group.customers],
      ),
    );
    scoped = scoped.map((customer) =>
      Array.isArray(customer.groups)
        ? {
            ...customer,
            groups: customer.groups.map((group: any) =>
              group?.id
                ? { ...group, customers: membersOf.get(group.id) ?? [] }
                : group,
            ),
          }
        : customer,
    );
  }
  return scoped;
}

/** Native customer refetch with scoped commerce relations. */
export async function refetchScopedCustomer(
  scope: MedusaContainer,
  id: string,
  fields: string[],
  attribution: OrderAttribution,
) {
  const split = customerRelationFields(fields);
  const customer = await refetchCustomer(id, scope, split.customer);
  if (!customer) return customer;
  return (
    await withScopedCustomerRelations(scope, [customer], split, attribution)
  )[0];
}

/** Native refetch of one group, with B2C members only. */
export async function refetchB2CCustomerGroup(
  scope: MedusaContainer,
  id: string,
  fields: string[],
) {
  const { group, members } = customerGroupFields(fields);
  const customerGroup = await refetchCustomerGroup(id, scope, group);
  if (!customerGroup) return customerGroup;
  return (await withB2CMembers(scope, [customerGroup], members))[0];
}

/** Customer groups are B2C groupings; Company groups carry B2B audiences. */
export async function guardB2CCustomerGroupMembers(
  req: MedusaRequest,
  _res: MedusaResponse,
  next: MedusaNextFunction,
) {
  const body = (req.validatedBody ?? req.body ?? {}) as { add?: string[] };
  const add = [...new Set(body.add ?? [])];
  if (!add.length) return next();
  const allowed = await matchingCustomerIds(
    req.scope,
    add,
    b2bCustomerFilter(),
  );
  if (add.some((id) => !allowed.has(id)))
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      "Customer groups only accept B2C customers",
    );
  return next();
}

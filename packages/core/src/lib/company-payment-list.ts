import { raw } from "@medusajs/framework/mikro-orm/core";
import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { ContainerRegistrationKeys, MedusaError } from "@medusajs/framework/utils";
import { z } from "@medusajs/framework/zod";
import { assertGlobalAdminContext } from "./authorize-admin";
import { salesCompanySql } from "../sales-scope";
import { companyOriginOrder } from "./order-segmentation";

const statuses = ["authorized", "partially_captured", "captured", "partially_refunded", "refunded", "canceled"] as const;
const dateRange = z.object({ $gte: z.coerce.date().optional(), $gt: z.coerce.date().optional(), $lte: z.coerce.date().optional(), $lt: z.coerce.date().optional(), $eq: z.coerce.date().optional() }).strict();
const schema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(20),
  offset: z.coerce.number().int().min(0).max(100000).default(0),
  q: z.string().trim().max(200).optional(),
  status: z.enum(statuses).optional(),
  company_id: z.string().trim().min(1).max(100).optional(),
  provider_id: z.string().trim().min(1).max(200).optional(),
  created_at: dateRange.optional(),
  order: z.enum(["created_at", "-created_at", "amount", "-amount"]).default("-created_at"),
}).strict();
export function companyPaymentListQuery(query: unknown) {
  const parsed = schema.safeParse(query);
  if (!parsed.success) throw new MedusaError(MedusaError.Types.INVALID_DATA, "Invalid B2B payment filters or page bounds");
  return parsed.data;
}

/** Read-only projection of actual native payments, captures and refunds.
 * Order attribution, filters and portfolio selection apply before count/page.
 * Monetary values remain decimal strings; no inferred proof or metadata amount.
 */
export async function listCompanyPayments(req: MedusaRequest, res: MedusaResponse) {
  assertGlobalAdminContext(req);
  const input = companyPaymentListQuery(req.query ?? {});
  const bindings: unknown[] = [];
  const scopeFilter = salesCompanySql(req.scope, "ctx.company_id");
  const selection = scopeFilter ? ` and (${scopeFilter.sql})` : "";
  if (scopeFilter) bindings.push(...scopeFilter.bindings);
  const relation = `with payment_rows as (
    select p.id, p.provider_id, p.currency_code, p.created_at, p.amount,
      p.captured_at, p.canceled_at, owned.order_id, owned.order_display_id,
      owned.company_id, owned.company_name,
      coalesce(captures.amount, 0) as captured_amount,
      coalesce(refunds.amount, 0) as refunded_amount,
      case when p.canceled_at is not null then 'canceled'
        when coalesce(captures.amount, 0) > 0 and coalesce(refunds.amount, 0) >= captures.amount then 'refunded'
        when coalesce(refunds.amount, 0) > 0 then 'partially_refunded'
        when coalesce(captures.amount, 0) >= p.amount then 'captured'
        when coalesce(captures.amount, 0) > 0 then 'partially_captured'
        else 'authorized' end as status
    from payment p
    join lateral (
      select o.id as order_id, o.display_id as order_display_id, ctx.company_id, c.name as company_name
      from order_payment_collection opc
      join "order" o on o.id = opc.order_id and o.deleted_at is null and o.is_draft_order = false
      join b2b_order_context ctx on ctx.order_id = o.id and ctx.deleted_at is null
      left join b2b_company c on c.id = ctx.company_id and c.deleted_at is null
      where opc.payment_collection_id = p.payment_collection_id and opc.deleted_at is null${selection}
      order by o.created_at, o.id limit 1
    ) owned on true
    left join lateral (select sum(cp.amount) as amount from capture cp where cp.payment_id = p.id and cp.deleted_at is null) captures on true
    left join lateral (select sum(rf.amount) as amount from refund rf where rf.payment_id = p.id and rf.deleted_at is null) refunds on true
    where p.deleted_at is null
  )`;
  const filters: string[] = [];
  for (const key of ["status", "company_id", "provider_id"] as const) {
    if (input[key]) { filters.push(`${key} = ?`); bindings.push(input[key]); }
  }
  if (input.q) {
    filters.push("(company_name ilike ? or order_display_id::text ilike ? or order_id ilike ? or id ilike ? or provider_id ilike ?)");
    const pattern = `%${input.q.replace(/[\\%_]/g, "\\$&")}%`;
    bindings.push(...Array(5).fill(pattern));
  }
  const operators = { $gte: ">=", $gt: ">", $lte: "<=", $lt: "<", $eq: "=" } as const;
  for (const [operator, boundary] of Object.entries(input.created_at ?? {})) {
    if (boundary) { filters.push(`created_at ${operators[operator as keyof typeof operators]} ?`); bindings.push(boundary); }
  }
  const where = filters.length ? ` where ${filters.join(" and ")}` : "";
  const db = req.scope.resolve(ContainerRegistrationKeys.PG_CONNECTION);
  const count = await db.raw(`${relation} select count(*) as count from payment_rows${where}`, bindings as any[]);
  const descending = input.order.startsWith("-");
  const orderColumn = input.order.replace(/^-/, "");
  const page = await db.raw(`${relation}
    select id, provider_id, currency_code, created_at, captured_at, canceled_at,
      order_id, order_display_id, company_id, company_name, status,
      amount::text as amount, captured_amount::text as captured_amount, refunded_amount::text as refunded_amount,
      (captured_amount - refunded_amount)::text as received_amount
    from payment_rows${where} order by payment_rows.${orderColumn} ${descending ? "desc" : "asc"}, payment_rows.id asc limit ? offset ?`,
    [...bindings, input.limit, input.offset] as any[]);
  res.setHeader("Cache-Control", "private, no-store");
  return res.json({ payments: page.rows, count: Number(count.rows[0]?.count ?? 0), limit: input.limit, offset: input.offset });
}

/** Optional Bank host bridge. This predicate filters the submission itself,
 * so its page/count never include personal orders or Company Drafts. */
export function companyBankSubmissionFilter(scope: MedusaRequest["scope"]) {
  const selection = salesCompanySql(scope, "bank_ctx.company_id");
  const predicate = raw(alias => `exists (
    select 1 from b2b_order_context bank_ctx
    join "order" bank_order on bank_order.id = bank_ctx.order_id
      and bank_order.deleted_at is null and bank_order.is_draft_order = false
    where bank_ctx.deleted_at is null and bank_ctx.order_id = ${alias}.order_id
      ${selection ? `and (${selection.sql})` : ""}
  )`, (selection?.bindings ?? []) as any[]);
  return { [predicate.toString()]: [] };
}

export type BankCommerceSegment = "personal" | "company";

function bankOrderScope(scope: MedusaRequest["scope"], order: string, segment: BankCommerceSegment) {
  if (segment === "personal") return { sql: `not ${companyOriginOrder(order)}`, bindings: [] as unknown[] };
  const selection = salesCompanySql(scope, "bank_scope_ctx.company_id");
  return {
    sql: `exists (select 1 from b2b_order_context bank_scope_ctx
      where bank_scope_ctx.deleted_at is null and bank_scope_ctx.order_id = ${order}.id
      ${selection ? `and (${selection.sql})` : ""})`,
    bindings: selection?.bindings ?? [],
  };
}

/** Complementary merchant scopes use durable attribution, never editable metadata.
 * Pending Company placements are excluded from personal tracking while their
 * attribution is incomplete; Company tracking requires a committed attribution.
 */
export function bankSubmissionScopeFilter(scope: MedusaRequest["scope"], segment: BankCommerceSegment) {
  const selection = bankOrderScope(scope, "bank_scope_order", segment);
  const predicate = raw(alias => `exists (select 1 from "order" bank_scope_order
    where bank_scope_order.id = ${alias}.order_id and bank_scope_order.deleted_at is null
      and bank_scope_order.is_draft_order = false and (${selection.sql}))`, selection.bindings as any[]);
  return { [predicate.toString()]: [] };
}

/** The same scope guards details, downloads and mutations before Bank executes them. */
export async function assertBankOrderScope(scope: MedusaRequest["scope"], orderId: string, segment: BankCommerceSegment) {
  const selection = bankOrderScope(scope, "bank_scope_order", segment);
  const result = await scope.resolve(ContainerRegistrationKeys.PG_CONNECTION).raw(
    `select bank_scope_order.id from "order" bank_scope_order
     where bank_scope_order.id = ? and bank_scope_order.deleted_at is null
       and bank_scope_order.is_draft_order = false and (${selection.sql}) limit 1`,
    [orderId, ...selection.bindings] as any[],
  );
  if (!result.rows.length) throw new MedusaError(MedusaError.Types.NOT_FOUND, "Bank transfer not found");
}

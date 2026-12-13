import { companyCustomerRelation } from "./lib/company-customer-relation";
import type { MedusaContainer } from "@medusajs/framework/types";
import { raw } from "@medusajs/framework/mikro-orm/core";
import { BigNumber, MedusaError } from "@medusajs/framework/utils";

/** Public SQL bridge, version 1. Both modules use the application's PostgreSQL database.
 * These names belong to Core; consumers must not infer other private table names. */
export const companyGroupMembershipRelation = Object.freeze({
  table: "b2b_company_group_membership",
  companyColumn: "company_id",
  groupColumn: "company_group_id",
  deletedColumn: "deleted_at",
  groupTable: "b2b_company_group",
  companyTable: "b2b_company",
});
export const SALES_SCOPE_KEY = "manta_sales_request_scope";
export const SALES_PORTFOLIO_LOCK = "manta-sales-portfolio";
export type SalesRequestScope = {
  actor_id: string;
  restricted: boolean;
  user_ids?: string[];
  unassigned?: boolean;
};
export type SalesResource =
  "company" | "order" | "customer" | "cart" | "group" | "owned";
export type SalesSql = { sql: string; bindings: unknown[] };
export interface SalesPortfolioCapability {
  readonly portfolioQuery: {
    portfolioPredicate(column: string, userIds: string[]): SalesSql;
    anyRepresentativePredicate(column: string): SalesSql;
    groupPredicate(column: string, userIds: string[]): SalesSql;
    orderPredicate?(column: string, userIds: string[]): SalesSql;
    anyOrderRepresentativePredicate?(column: string): SalesSql;
  };
  getProfile(
    userId: string,
  ): Promise<{ user_id: string; mode: string; active: boolean } | null>;
  effectiveRepresentatives(companyIds: string[]): Promise<any>;
  captureFact(input: Record<string, unknown>, context?: any): Promise<any>;
  prepareFact(input: Record<string, unknown>, context?: any): Promise<any>;
  prepareOrderValidation(
    input: Record<string, unknown>,
    validationId: string,
    replaceUncommitted: boolean,
    context?: any,
  ): Promise<any>;
  commitFact(key: string, resourceId?: string, context?: any): Promise<any>;
  factsForResources(
    type: string,
    ids: string[],
  ): Promise<Record<string, any[]>>;
}
/** Optional extension; Core remains usable without the plugin. */
export function salesCapability(
  scope: MedusaContainer,
): SalesPortfolioCapability | undefined {
  if (
    !scope ||
    typeof scope.hasRegistration !== "function" ||
    !scope.hasRegistration("sales_representative")
  )
    return undefined;
  return scope.resolve("sales_representative");
}
export function currentSalesScope(
  scope: MedusaContainer,
): SalesRequestScope | undefined {
  if (
    !scope ||
    typeof scope.hasRegistration !== "function" ||
    !scope.hasRegistration(SALES_SCOPE_KEY)
  )
    return undefined;
  return scope.resolve(SALES_SCOPE_KEY);
}
export function hasSalesSelection(scope: MedusaContainer) {
  const selection = currentSalesScope(scope);
  return Boolean(
    selection && (selection.user_ids !== undefined || selection.unassigned),
  );
}
export function salesCompanySql(
  scope: MedusaContainer,
  column: string,
): SalesSql | undefined {
  const selection = currentSalesScope(scope);
  const capability = salesCapability(scope);
  if (!selection || !capability) return undefined;
  if (selection.unassigned) {
    // An empty user list means any active representative for this explicit predicate.
    const predicate =
      capability.portfolioQuery.anyRepresentativePredicate(column);
    return { sql: `not (${predicate.sql})`, bindings: predicate.bindings };
  }
  if (selection.user_ids === undefined) return undefined;
  if (!selection.user_ids.length) return { sql: "false", bindings: [] };
  return capability.portfolioQuery.portfolioPredicate(
    column,
    selection.user_ids,
  );
}
export function salesResourceSql(
  scope: MedusaContainer,
  kind: SalesResource,
  alias: string,
): SalesSql | undefined {
  if (kind === "customer") {
    const selection = currentSalesScope(scope);
    if (!hasSalesSelection(scope)) return undefined;
    const capability = salesCapability(scope);
    if (!capability) return { sql: "false", bindings: [] };
    if (selection?.unassigned) {
      const any = companyCustomerRelation(alias);
      const assigned = companyCustomerRelation(alias, column => capability.portfolioQuery.anyRepresentativePredicate(column));
      return { sql: `(${any.sql} and not (${assigned.sql}))`, bindings: assigned.bindings };
    }
    return companyCustomerRelation(alias, column => salesCompanySql(scope, column)!);
  }
  if (kind === "order") {
    const selection = currentSalesScope(scope);
    const query = salesCapability(scope)?.portfolioQuery;
    if (selection?.unassigned && query?.anyOrderRepresentativePredicate) {
      const any = query.anyOrderRepresentativePredicate(`${alias}.id`);
      return { sql: `not (${any.sql})`, bindings: any.bindings };
    }
    if (selection?.user_ids !== undefined && query?.orderPredicate)
      return query.orderPredicate(`${alias}.id`, selection.user_ids);
  }
  const column =
    kind === "company"
      ? `${alias}.id`
      : kind === "owned"
        ? `${alias}.company_id`
        : "sales_company.company_id";
  const predicate = salesCompanySql(scope, column);
  if (!predicate) return undefined;
  if (kind === "company" || kind === "owned") return predicate;
  const relation =
    kind === "order"
      ? "b2b_order_context"
      : kind === "cart"
        ? "b2b_cart_context"
        : companyGroupMembershipRelation.table;
  const foreign =
    kind === "order"
      ? "order_id"
      : kind === "cart"
        ? "cart_id"
        : "company_group_id";
  const assignedGroup =
    kind === "group" && currentSalesScope(scope)?.user_ids
      ? salesCapability(scope)!.portfolioQuery.groupPredicate(
          `${alias}.id`,
          currentSalesScope(scope)!.user_ids!,
        )
      : undefined;
  return {
    sql: `(${assignedGroup ? `(${assignedGroup.sql}) or ` : ""}exists (select 1 from ${relation} sales_company where sales_company.${foreign} = ${alias}.id and sales_company.deleted_at is null and (${predicate.sql})))`,
    bindings: [...(assignedGroup?.bindings ?? []), ...predicate.bindings],
  };
}
/** Single-use ORM fragment, generated immediately before the database call. */
export function salesResourceFilter(
  scope: MedusaContainer,
  kind: SalesResource,
): Record<string, unknown> {
  if (!hasSalesSelection(scope)) return {};
  // MikroORM invokes raw callbacks with its internal [::alias::] token, not
  // an SQL identifier. Build the public descriptor using a trusted identifier,
  // then let the ORM substitute only this reserved alias at the query boundary.
  const descriptor = salesResourceSql(scope, kind, "sales_orm_scope") ?? {
    sql: "false", bindings: [],
  };
  const predicate = raw(
    (alias) => descriptor.sql.replaceAll("sales_orm_scope.", `${alias}.`),
    descriptor.bindings as any[],
  );
  return { [predicate.toString()]: [] };
}
export function withSalesFilter(
  scope: MedusaContainer,
  filters: Record<string, any>,
  kind: SalesResource,
) {
  if (!hasSalesSelection(scope)) return filters;
  const { q, ...rest } = filters;
  return {
    ...(q === undefined ? {} : { q }),
    $and: [rest, salesResourceFilter(scope, kind)],
  };
}
export async function assertSalesCompany(
  scope: MedusaContainer,
  companyId: string,
) {
  if (!hasSalesSelection(scope)) return;
  const service = scope.resolve<any>("b2b_core");
  const rows = await service.listCompanies(
    withSalesFilter(scope, { id: companyId }, "company"),
    { take: 1, select: ["id"] },
  );
  if (!rows.length)
    throw new MedusaError(
      MedusaError.Types.NOT_FOUND,
      "Company resource not found",
    );
}
export async function enrichSalesContext(
  scope: MedusaContainer,
  rows: any[],
  kind: SalesResource = "owned",
) {
  const capability = salesCapability(scope);
  if (!capability || !rows.length) return rows;
  const companyId = (row: any) =>
    kind === "company"
      ? row.id
      : (row.company_id ?? row.b2b_context?.company_id ?? row.company?.id);
  const ids = [...new Set<string>(rows.map(companyId).filter(Boolean))];
  if (!ids.length) return rows;
  const [representatives, facts] = await Promise.all([
    capability.effectiveRepresentatives(ids),
    kind === "order" || rows.some((row) => row.draft_order_id)
      ? capability.factsForResources(
          kind === "order" ? "order" : "proposition",
          rows.map((row) => row.id),
        )
      : Promise.resolve({} as Record<string, any[]>),
  ]);
  const forCompany = (id: string) =>
    representatives instanceof Map
      ? (representatives.get(id) ?? [])
      : Array.isArray(representatives)
        ? representatives.filter((r: any) => r.company_id === id)
        : (representatives[id] ?? []);
  return rows.map((row) => ({
    ...row,
    sales_representatives: forCompany(companyId(row)),
    sales_attribution:
      facts[row.id]
        ?.filter(
          (fact: any) =>
            fact.name ===
            (kind === "order" ? "order.placed" : "proposition.published"),
        )
        .at(-1) ?? null,
  }));
}

/** Use the native exact value, never its numeric/JSON projection or precision-padded string. */
export function nativeSalesAmount(value: any): string | null {
  if (value == null) return null;
  try {
    if (typeof value === "number" && Math.abs(value) > Number.MAX_SAFE_INTEGER)
      throw new MedusaError(MedusaError.Types.INVALID_DATA, "Unsafe numeric amount");
    const decimal = new BigNumber(value).bigNumber;
    if (!decimal?.isFinite() || (decimal.isNegative() && !decimal.isZero()))
      throw new MedusaError(MedusaError.Types.INVALID_DATA, "Invalid amount");
    // Bound decimal expansion before toFixed (e.g. an adversarial exponent).
    // The ledger accepts the same 4096 digits per nonnegative decimal fact.
    const scale = decimal.decimalPlaces() ?? 0;
    const integerDigits = Math.max(1, (decimal.e ?? 0) + 1);
    if (integerDigits + scale > 4096)
      throw new MedusaError(MedusaError.Types.INVALID_DATA, "Amount too large");
    return decimal.toFixed();
  } catch {
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      "Invalid commercial amount",
    );
  }
}

/** Prepare once at a durable business boundary, commit only after the native operation succeeds. */
export async function prepareSalesOrder(
  scope: MedusaContainer,
  orderId: string,
  companyId: string,
  native: any,
  actor?: { id?: string | null; type?: string },
  validation?: { id: string; replaceUncommitted: boolean },
) {
  const capability = salesCapability(scope);
  if (!capability) return;
  const input = {
    name: "order.placed",
    company_id: companyId,
    subject_type: "order",
    subject_id: orderId,
    dedupe_key: `order.placed:${orderId}`,
    occurred_at: new Date().toISOString(),
    currency_code: native.currency_code,
    amount: nativeSalesAmount(native.raw_total ?? native.total),
    actor_id: actor?.id ?? null,
    actor_type: actor?.type ?? "system",
    ...(native.proposition_id
      ? { source_type: "proposition", source_id: native.proposition_id }
      : {}),
  };
  if (validation)
    await capability.prepareOrderValidation(
      input,
      validation.id,
      validation.replaceUncommitted,
    );
  else await capability.prepareFact(input);
}
export async function commitSalesOrder(
  scope: MedusaContainer,
  orderId: string,
) {
  const capability = salesCapability(scope);
  if (capability) {
    const fact = await (capability as any).getFactByKey(
      `order.placed:${orderId}`,
    );
    if (fact) await capability.commitFact(`order.placed:${orderId}`, orderId);
  }
}

/** Adapter installed by an optional plugin after module bootstrap. Callbacks run inside
 * Core's current transaction; a callback failure rolls back the business mutation. */
export interface SalesCoreAdapter {
  companyCreated(companyId: string, audit: any, context: any): Promise<void>;
  assertSingle(context: any): Promise<void>;
}

import { MedusaError } from "@medusajs/framework/utils";
/** Public relational and historical contracts. No member projection is persisted. */
export const PORTFOLIO_LOCK = "manta-sales-portfolio";
export type MembershipRelation = {
  table: string;
  companyColumn: string;
  groupColumn: string;
  deletedColumn: string;
};
export type Representative = {
  user_id: string;
  name: string;
  origins?: Array<{
    type: "direct" | "group";
    group_id?: string;
    name?: string;
  }>;
};
export type CommercialFactInput = {
  name: string;
  company_id: string;
  subject_type: string;
  subject_id: string;
  dedupe_key: string;
  occurred_at: string;
  representatives: Representative[];
  responsible_user_id?: string | null;
  actor_id?: string | null;
  actor_type?: string | null;
  source_type?: string | null;
  source_id?: string | null;
  currency_code?: string | null;
  amount?: string | null;
  payload?: Record<string, unknown>;
};
export type CommercialFact = ReturnType<typeof normalizeFact>;
const identifier = /^[a-z_][a-z0-9_]*(\.[a-z_][a-z0-9_]*)?$/i;
const defaultRelation: MembershipRelation = {
  table: "b2b_company_group_membership",
  companyColumn: "company_id",
  groupColumn: "company_group_id",
  deletedColumn: "deleted_at",
};
/** Descriptor is the public Core sales-scope relation, or a test-owned equivalent. */
export function portfolioPredicate(
  companyColumn: string,
  userIds: string[],
  relation: MembershipRelation = defaultRelation,
) {
  return buildPredicate(companyColumn, [...new Set(userIds)], relation);
}
export function anyRepresentativePredicate(
  companyColumn: string,
  relation: MembershipRelation = defaultRelation,
) {
  return buildPredicate(companyColumn, null, relation);
}
/** Assigned groups remain visible even before their first member is added. */
export function groupPredicate(groupColumn: string, userIds: string[]) {
  if (!identifier.test(groupColumn))
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      "Invalid portfolio query identifier",
    );
  const ids = [...new Set(userIds)];
  if (!ids.length) return { sql: "false", bindings: [] as unknown[] };
  return {
    sql: `exists(select 1 from sales_group_assignment sga join sales_profile sp on sp.user_id=sga.user_id and sp.deleted_at is null and sp.active=true join "user" su on su.id=sp.user_id and su.deleted_at is null join b2b_company_group sg on sg.id=sga.company_group_id and sg.deleted_at is null where sga.deleted_at is null and sga.company_group_id=${groupColumn} and sga.user_id in (${ids.map(() => "?").join(",")}))`,
    bindings: ids as unknown[],
  };
}
function buildPredicate(
  companyColumn: string,
  userIds: string[] | null,
  relation: MembershipRelation,
) {
  if (
    ![companyColumn, ...Object.values(relation)].every((value) =>
      identifier.test(value),
    )
  )
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      "Invalid portfolio query identifier",
    );
  if (userIds?.length === 0) return { sql: "false", bindings: [] as unknown[] };
  const placeholders = userIds?.map(() => "?").join(",");
  const directFilter = userIds ? ` and sa.user_id in (${placeholders})` : "";
  const groupFilter = userIds ? ` and sga.user_id in (${placeholders})` : "";
  return {
    sql: `(exists(select 1 from b2b_company sc where sc.id=${companyColumn} and sc.deleted_at is null) and (exists(select 1 from sales_assignment sa join sales_profile sp on sp.user_id=sa.user_id and sp.deleted_at is null and sp.active=true join "user" su on su.id=sp.user_id and su.deleted_at is null where sa.deleted_at is null and sa.company_id=${companyColumn}${directFilter}) or exists(select 1 from sales_group_assignment sga join sales_profile sp on sp.user_id=sga.user_id and sp.deleted_at is null and sp.active=true join "user" su on su.id=sp.user_id and su.deleted_at is null join ${relation.table} sgm on sgm.${relation.groupColumn}=sga.company_group_id and sgm.${relation.deletedColumn} is null join b2b_company_group scg on scg.id=sga.company_group_id and scg.deleted_at is null where sga.deleted_at is null and sgm.${relation.companyColumn}=${companyColumn}${groupFilter})))`,
    bindings: userIds
      ? ([...userIds, ...userIds] as unknown[])
      : ([] as unknown[]),
  };
}
const decimal = /^(0|[1-9][0-9]*)(\.[0-9]+)?$/;
type DecimalAmount = { units: bigint; scale: number };
function amountUnits(value: string, bounded = true): DecimalAmount {
  if (
    typeof value !== "string" ||
    (bounded && value.length - (value.includes(".") ? 1 : 0) > 4096) ||
    !decimal.test(value)
  )
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      "Invalid commercial amount",
    );
  const [whole, rawFraction = ""] = value.split(".");
  const fraction = rawFraction.replace(/0+$/, "");
  return { units: BigInt(whole + fraction), scale: fraction.length };
}
function amountString({ units, scale }: DecimalAmount) {
  if (scale === 0) return units.toString();
  const digits = units.toString().padStart(scale + 1, "0");
  const whole = digits.slice(0, -scale);
  const fraction = digits.slice(-scale).replace(/0+$/, "");
  return `${whole}${fraction ? `.${fraction}` : ""}`;
}
function addAmounts(subtotal: string, amount: string) {
  // Only the incoming fact is bounded. An exact internal subtotal may gain digits.
  const left = amountUnits(subtotal, false);
  const right = amountUnits(amount);
  const scale = Math.max(left.scale, right.scale);
  return amountString({
    units:
      left.units * 10n ** BigInt(scale - left.scale) +
      right.units * 10n ** BigInt(scale - right.scale),
    scale,
  });
}
export function normalizeFact(input: CommercialFactInput) {
  for (const key of [
    "name",
    "company_id",
    "subject_type",
    "subject_id",
    "dedupe_key",
  ] as const)
    if (
      typeof input[key] !== "string" ||
      !input[key].trim() ||
      input[key].length > 300
    )
      throw new MedusaError(MedusaError.Types.INVALID_DATA, `Invalid ${key}`);
  if (!Number.isFinite(Date.parse(input.occurred_at)))
    throw new MedusaError(MedusaError.Types.INVALID_DATA, "Invalid fact date");
  if (!Array.isArray(input.representatives))
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      "Invalid attribution",
    );
  const representatives = [
    ...new Map(
      input.representatives.map((rep) => {
        if (!rep.user_id || !rep.name)
          throw new MedusaError(
            MedusaError.Types.INVALID_DATA,
            "Invalid representative",
          );
        return [
          rep.user_id,
          { user_id: rep.user_id, name: rep.name, origins: rep.origins ?? [] },
        ];
      }),
    ).values(),
  ].sort((a, b) => a.user_id.localeCompare(b.user_id));
  const responsible =
    input.responsible_user_id ??
    (representatives.length === 1 ? representatives[0].user_id : null);
  if (
    responsible &&
    !representatives.some((rep) => rep.user_id === responsible)
  )
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      "Responsible representative is outside the attribution",
    );
  if (input.currency_code && !/^[a-z]{3}$/.test(input.currency_code))
    throw new MedusaError(MedusaError.Types.INVALID_DATA, "Invalid currency");
  const amount =
    input.amount == null ? null : amountString(amountUnits(input.amount));
  if (input.amount != null && !input.currency_code)
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      "Currency is required for amounts",
    );
  return {
    ...input,
    occurred_at: new Date(input.occurred_at).toISOString(),
    representatives,
    responsible_user_id: responsible,
    actor_id: input.actor_id ?? null,
    actor_type: input.actor_type ?? null,
    source_type: input.source_type ?? null,
    source_id: input.source_id ?? null,
    currency_code: input.currency_code ?? null,
    amount,
    payload: input.payload ?? {},
  };
}
export type ReportRow = {
  user_id: string;
  name: string;
  currency_code: string | null;
  orders_count: number;
  orders_total: string;
  quote_requests_count: number;
  sales_proposals_count: number;
  open_followups: number;
  overdue_followups: number;
  cancelled_orders_count: number;
  refunds_total: string;
};
const blank = (
  user_id: string,
  name: string,
  currency_code: string | null,
): ReportRow => ({
  user_id,
  name,
  currency_code,
  orders_count: 0,
  orders_total: "0",
  quote_requests_count: 0,
  sales_proposals_count: 0,
  open_followups: 0,
  overdue_followups: 0,
  cancelled_orders_count: 0,
  refunds_total: "0",
});
function contribute(row: ReportRow, fact: CommercialFact) {
  if (fact.name === "order.placed") {
    row.orders_count++;
    row.orders_total = addAmounts(row.orders_total, fact.amount ?? "0");
  }
  if (fact.name === "quote.requested") row.quote_requests_count++;
  if (fact.name === "proposition.published") row.sales_proposals_count++;
  if (fact.name === "order.cancelled") row.cancelled_orders_count++;
  if (fact.name === "order.refunded")
    row.refunds_total = addAmounts(row.refunds_total, fact.amount ?? "0");
}
/** Input must already be scoped by current visibility. Facts are unique business facts. */
export function reportFacts(
  input: CommercialFact[],
  attribution: "associated" | "responsible" = "associated",
) {
  const unique = [...new Map(input.map((f) => [f.dedupe_key, f])).values()];
  const byUser = new Map<string, ReportRow>();
  const totals = new Map<string, ReportRow>();
  const counted = new Set<string>();
  let non_additive = false;
  const add = (row: ReportRow, fact: CommercialFact) => {
    const uniqueSubject = [
      "order.placed",
      "quote.requested",
      "proposition.published",
      "order.cancelled",
    ].includes(fact.name);
    const key = `${row.user_id}:${row.currency_code}:${fact.name}:${fact.subject_type}:${fact.subject_id}`;
    if (uniqueSubject && counted.has(key)) return;
    if (uniqueSubject) counted.add(key);
    contribute(row, fact);
  };
  for (const fact of unique) {
    const currency = fact.currency_code ?? "none";
    if (!totals.has(currency))
      totals.set(currency, blank("all", "All", fact.currency_code));
    add(totals.get(currency)!, fact);
    const reps =
      attribution === "responsible"
        ? fact.responsible_user_id
          ? fact.representatives.filter(
              (rep) => rep.user_id === fact.responsible_user_id,
            )
          : fact.representatives.length > 1
            ? [{ user_id: "shared", name: "Shared attribution" }]
            : [{ user_id: "unattributed", name: "Unattributed" }]
        : fact.representatives.length
          ? fact.representatives
          : [{ user_id: "unattributed", name: "Unattributed" }];
    if (reps.length > 1) non_additive = true;
    for (const rep of reps) {
      const key = `${rep.user_id}:${currency}`;
      if (!byUser.has(key))
        byUser.set(key, blank(rep.user_id, rep.name, fact.currency_code));
      add(byUser.get(key)!, fact);
    }
  }
  return {
    rows: [...byUser.values()],
    totals: [...totals.values()],
    non_additive,
  };
}

/** A durable retry retains its snapshot; a new leased validation can abandon an uncommitted one. */
export function orderValidationAction(
  previous: { state: string; payload?: Record<string, unknown> | null } | null,
  validationId: string,
  replaceUncommitted: boolean,
): "create" | "keep" | "replace" {
  if (
    typeof validationId !== "string" ||
    !validationId ||
    validationId.length > 300
  )
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      "Invalid order validation identity",
    );
  if (!previous) return "create";
  if (
    previous.state !== "prepared" ||
    previous.payload?.validation_id === validationId
  )
    return "keep";
  return replaceUncommitted ? "replace" : "keep";
}

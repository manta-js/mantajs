import { MedusaError } from "@medusajs/framework/utils";
export const PORTFOLIO_LOCK = "manta-sales-portfolio";
export type Representative = {
  user_id: string;
  first_name?: string | null;
  last_name?: string | null;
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
const checkColumn = (column: string) => {
  if (!identifier.test(column)) throw new MedusaError(MedusaError.Types.INVALID_DATA, "Invalid portfolio query identifier");
};
function companyPredicate(column: string, userIds: string[] | null) {
  checkColumn(column);
  const ids = userIds === null ? null : [...new Set(userIds)];
  if (ids?.length === 0) return {sql:"false",bindings:[] as unknown[]};
  return {
    sql: `exists(select 1 from sales_assignment sa join "user" su on su.id=sa.user_id and su.deleted_at is null where sa.deleted_at is null and sa.company_id=${column}${ids ? ` and sa.user_id in (${ids.map(()=>"?").join(",")})` : ""})`,
    bindings: (ids ?? []) as unknown[],
  };
}
export const portfolioPredicate = (column: string, userIds: string[]) => companyPredicate(column,userIds);
export const anyRepresentativePredicate = (column: string) => companyPredicate(column,null);
/** V1 has no group assignments. */
export const groupPredicate = (column: string, _userIds: string[]) => {checkColumn(column);return {sql:"false",bindings:[] as unknown[]};};
function factPredicate(column: string, userIds: string[] | null) {
  checkColumn(column);
  const ids = userIds === null ? null : [...new Set(userIds)];
  if (ids?.length === 0) return {sql:"false",bindings:[] as unknown[]};
  return {
    sql: `exists(select 1 from sales_fact sf where sf.subject_id=${column} and sf.subject_type='order' and sf.name='order.placed' and sf.state='committed' and sf.deleted_at is null and sf.responsible_user_id is not null${ids ? ` and sf.responsible_user_id in (${ids.map(()=>"?").join(",")})` : ""})`,
    bindings: (ids ?? []) as unknown[],
  };
}
/** Historic orders retain their responsible even after reassignment or user deletion. */
export const orderPredicate = (column: string, userIds: string[]) => factPredicate(column,userIds);
export const anyOrderRepresentativePredicate = (column: string) => factPredicate(column,null);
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
  if (representatives.length > 1)
    throw new MedusaError(MedusaError.Types.INVALID_DATA, "A Company has one representative");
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

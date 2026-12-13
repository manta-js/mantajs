import { isUniqueViolation } from "./concurrency";
import { purchaseRulesEnabled } from "./settings";
import { currentRuleVersions, companyRuleContext } from "./lists-runtime";
import { resolveRule } from "./rule-lists";
import { createHash } from "node:crypto";
import type {
  MedusaContainer,
  IApiKeyModuleService,
} from "@medusajs/framework/types";
import {
  ContainerRegistrationKeys,
  MedusaError,
  Modules,
} from "@medusajs/framework/utils";
import { z } from "@medusajs/framework/zod";
import type PurchaseRulesService from "../modules/purchase-rules/service";
import { decimal, evaluateMinimum, merchandiseAmount } from "./policy";
const identifier = z.string().regex(/^[a-zA-Z0-9_-]{1,120}$/);
export const writeMinimumSchema = z
  .object({
    scope: z.enum(["shop", "company", "cart"]),
    scope_id: identifier,
    currency_code: z.string().regex(/^[a-z]{3}$/),
    amount: z
      .union([
        z.string().regex(/^(?:0|[1-9]\d*)(?:\.\d{1,12})?$/),
        z.number().finite().nonnegative(),
      ])
      .nullable(),
    expected_version: z.number().int().min(0).max(2147483646),
    reason: z.string().trim().min(1).max(1000),
    request_key: z.string().regex(/^[a-zA-Z0-9_.:-]{1,150}$/),
  })
  .strict();
export type PurchaseRulesActorType = "user" | "api-key";
export type PurchaseRulesActor = {
  actor_id: string;
  actor_type?: PurchaseRulesActorType;
};
export type WriteMinimumInput = z.infer<typeof writeMinimumSchema> & {
  actor_id: string;
  actor_type?: PurchaseRulesActorType;
};
export type CoreService = {
  retrieveCompany(
    id: string,
  ): Promise<{ id: string; currency_code: string; status: string }>;
  listCartContexts(
    filters: Record<string, unknown>,
  ): Promise<{ company_id: string; cart_id: string }[]>;
};
export const rules = (container: MedusaContainer) =>
  container.resolve<PurchaseRulesService>("purchase_rules");
export const keyOf = (scope: string, scopeId: string, currency: string) =>
  `${scope}:${scopeId}:${currency}`;
export async function currentPolicy(
  container: MedusaContainer,
  scope: "shop" | "company" | "cart",
  scopeId: string,
  currency: string,
) {
  const [row] = await rules(container).listPurchaseMinimumVersions(
    { policy_key: keyOf(scope, scopeId, currency) },
    { order: { version: "DESC" }, take: 1 },
  );
  return row;
}
export async function cartContext(container: MedusaContainer, cartId: string) {
  const core = container.resolve<CoreService>("b2b_core");
  const [binding] = await core.listCartContexts({ cart_id: cartId });
  if (!binding)
    throw new MedusaError(
      MedusaError.Types.NOT_FOUND,
      "Company cart not found",
    );
  const company = await core.retrieveCompany(binding.company_id);
  const { data } = await container
    .resolve(ContainerRegistrationKeys.QUERY)
    .graph({
      entity: "cart",
      filters: { id: cartId },
      fields: [
        "id",
        "currency_code",
        "completed_at",
        "item_total",
        "item_tax_total",
        "raw_item_total",
        "raw_item_tax_total",
      ],
    });
  const cart = data[0];
  if (
    !cart ||
    cart.currency_code !== company.currency_code ||
    company.status !== "active"
  )
    throw new MedusaError(
      MedusaError.Types.NOT_ALLOWED,
      "Company cart is unavailable",
    );
  return { cart, company };
}
export async function evaluateCartMinimum(
  container: MedusaContainer,
  cartId: string,
  expectedCompanyId?: string,
) {
  const { cart, company } = await cartContext(container, cartId);
  if (expectedCompanyId && company.id !== expectedCompanyId)
    throw new MedusaError(
      MedusaError.Types.FORBIDDEN,
      "Cart is not available to this Company",
    );
  return evaluateResourceMinimum(container, { company_id: company.id, currency_code: cart.currency_code as string, merchandise_amount: merchandiseAmount(cart), cart_id: cartId });
}
/** Shared policy selection. A Draft has no Cart exception; its amount is reloaded by its typed gateway. */
export async function evaluateResourceMinimum(container: MedusaContainer, input: { company_id: string; currency_code: string; merchandise_amount: string; cart_id?: string }) {
  const currency = input.currency_code;
  if (!(await purchaseRulesEnabled(container)))
    return {
      ...evaluateMinimum({
        cart_id: input.cart_id,
        company_id: input.company_id,
        currency_code: currency,
        merchandise_amount: input.merchandise_amount,
      }),
      enabled: false,
    };
  const [shop, companyRule, cartRule] = await Promise.all([
    currentPolicy(container, "shop", "default", currency),
    currentPolicy(container, "company", input.company_id, currency),
    input.cart_id ? currentPolicy(container, "cart", input.cart_id, currency) : Promise.resolve(undefined),
  ]);
  const resolved = resolveRule(
    {
      ...(await companyRuleContext(container, input.company_id)),
      kind: "amount",
      currency_code: currency,
    },
    await currentRuleVersions(container, {
      kind: "amount",
      currency_code: currency,
    }),
  );
  // New lists share the targeted comparison with legacy company rules. New
  // explicit defaults are used only when no targeted amount exists.
  const effectiveShop =
    resolved.source === "default"
      ? { amount: resolved.value, version: resolved.policy_version! }
      : shop;
  return {
    enabled: true,
    ...evaluateMinimum({
      lists:
        resolved.source === "list"
          ? [{ amount: resolved.value, version: resolved.policy_version! }]
          : [],
      cart_id: input.cart_id,
      company_id: input.company_id,
      currency_code: currency,
      merchandise_amount: input.merchandise_amount,
      shop: effectiveShop,
      company: companyRule,
      cart: cartRule,
    }),
  };
}
/** Validate an already authenticated/trusted actor against current native metadata.
 * IDs are audit identities, never authentication credentials. No token is read here. */
export async function requirePurchaseRulesActor(
  container: MedusaContainer,
  input: PurchaseRulesActor,
): Promise<{ actor_id: string; actor_type: PurchaseRulesActorType }> {
  const { actor_id, actor_type = "user" } = input;
  if (
    typeof actor_id !== "string" ||
    !actor_id ||
    !/^[a-zA-Z0-9_-]{1,120}$/.test(actor_id)
  )
    throw new MedusaError(
      MedusaError.Types.UNAUTHORIZED,
      "An authenticated merchant actor is required",
    );
  if (actor_type === "user") {
    const merchant = await container
      .resolve<{ retrieveUser(id: string): Promise<{ id: string }> }>(
        Modules.USER,
      )
      .retrieveUser(actor_id)
      .catch(() => null);
    if (!merchant || merchant.id !== actor_id)
      throw new MedusaError(
        MedusaError.Types.UNAUTHORIZED,
        "An existing merchant User is required",
      );
    return { actor_id, actor_type };
  }
  if (actor_type !== "api-key")
    throw new MedusaError(
      MedusaError.Types.UNAUTHORIZED,
      "Unsupported merchant actor type",
    );
  const key = await container
    .resolve<IApiKeyModuleService>(Modules.API_KEY)
    .retrieveApiKey(actor_id, {
      select: ["id", "type", "revoked_at", "deleted_at"],
    })
    .catch(() => null);
  // Native 2.22.5 uses revoked_at for immediate or scheduled revocation; no expires_at exists.
  const revokedAt = key?.revoked_at;
  const validUntil =
    revokedAt instanceof Date
      ? revokedAt.getTime()
      : typeof revokedAt === "string"
        ? Date.parse(revokedAt)
        : Number.NaN;
  if (
    !key ||
    key.id !== actor_id ||
    key.type !== "secret" ||
    key.deleted_at !== null ||
    (revokedAt !== null &&
      (!Number.isFinite(validUntil) || validUntil <= Date.now()))
  )
    throw new MedusaError(
      MedusaError.Types.UNAUTHORIZED,
      "An active native secret API key is required",
    );
  return { actor_id, actor_type };
}

/** Privileged backend operation. HTTP callers must use authenticated Admin routes. */
export async function writeMinimum(
  container: MedusaContainer,
  raw: WriteMinimumInput,
) {
  const { actor_id, actor_type, ...body } = raw;
  const actor = await requirePurchaseRulesActor(container, {
    actor_id,
    actor_type,
  });
  if (!(await purchaseRulesEnabled(container)))
    throw new MedusaError(
      MedusaError.Types.NOT_ALLOWED,
      "Purchase Rules is disabled; history remains available",
    );
  const parsed = writeMinimumSchema.safeParse(body);
  if (!parsed.success)
    throw new MedusaError(MedusaError.Types.INVALID_DATA, parsed.error.message);
  const input = parsed.data;
  const amount = input.amount === null ? null : decimal(input.amount).toFixed();
  let companyId: string | null = null;
  if (input.scope === "shop" && input.scope_id !== "default")
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      "Shop scope_id must be default",
    );
  if (input.scope === "company") {
    const company = await container
      .resolve<CoreService>("b2b_core")
      .retrieveCompany(input.scope_id);
    if (company.currency_code !== input.currency_code)
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        "Company currency mismatch",
      );
    companyId = company.id;
  }
  if (input.scope === "cart") {
    const { cart, company } = await cartContext(container, input.scope_id);
    if (cart.completed_at)
      throw new MedusaError(
        MedusaError.Types.NOT_ALLOWED,
        "A completed cart cannot receive an exception",
      );
    if (cart.currency_code !== input.currency_code)
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        "Cart currency mismatch",
      );
    companyId = company.id;
  }
  const fingerprint = createHash("sha256")
    .update(
      JSON.stringify(
        actor.actor_type === "user"
          ? { ...input, amount, actor_id, company_id: companyId }
          : {
              ...input,
              amount,
              actor_id,
              company_id: companyId,
              actor_type: actor.actor_type,
            },
      ),
    )
    .digest("hex");
  const svc = rules(container);
  const [prior] = await svc.listPurchaseMinimumVersions(
    { request_key: input.request_key },
    { take: 1 },
  );
  if (prior) {
    if (prior.fingerprint !== fingerprint)
      throw new MedusaError(
        MedusaError.Types.CONFLICT,
        "Request key was used with different input",
      );
    return prior;
  }
  const current = await currentPolicy(
    container,
    input.scope,
    input.scope_id,
    input.currency_code,
  );
  if ((current?.version ?? 0) !== input.expected_version)
    throw new MedusaError(
      MedusaError.Types.CONFLICT,
      "Minimum policy changed; reload before saving",
    );
  try {
    const { expected_version, ...record } = input;
    return await svc.createPurchaseMinimumVersions({
      ...record,
      amount,
      company_id: companyId,
      policy_key: keyOf(input.scope, input.scope_id, input.currency_code),
      version: expected_version + 1,
      actor_id,
      actor_type: actor.actor_type,
      fingerprint,
    });
  } catch (error) {
    if (!isUniqueViolation(error)) throw error;
    const [replay] = await svc.listPurchaseMinimumVersions(
      { request_key: input.request_key },
      { take: 1 },
    );
    if (replay?.fingerprint === fingerprint) return replay;
    const newest = await currentPolicy(
      container,
      input.scope,
      input.scope_id,
      input.currency_code,
    );
    if (newest && newest.version > input.expected_version)
      throw new MedusaError(
        MedusaError.Types.CONFLICT,
        "Concurrent minimum policy change; reload before saving",
      );
    throw error;
  }
}

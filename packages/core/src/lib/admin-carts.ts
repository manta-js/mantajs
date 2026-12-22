import { enrichSalesContext, withSalesFilter, salesCompanySql, hasSalesSelection } from "../sales-scope";
import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import {
  ContainerRegistrationKeys,
  MedusaError,
} from "@medusajs/framework/utils";
import { raw } from "@medusajs/framework/mikro-orm/core";
import { z } from "@medusajs/framework/zod";
import { core } from "./context";
import { getCartPurchaseState } from "./cart-hold";
import { cartMilestones, cartTransferRequestFact } from "./admin-cart-activity";
import { cartCheckoutFact, cartDetailAllows } from "./admin-cart-checkout";
import {
  cartPurchaseState,
  type CartPurchaseStateDTO,
} from "../modules/b2b-core/cart-hold";
const key = z.string().min(1).max(120);
const listSchema = z
  .object({
    offset: z.coerce.number().int().min(0).default(0),
    limit: z.coerce.number().int().min(1).max(100).default(20),
    company_id: key.optional(),
    q: z.string().trim().max(200).optional(),
    order: z.enum(["created_at", "-created_at", "updated_at", "-updated_at"]).optional(),
  })
  .strict();
function parse<T>(schema: z.ZodType<T>, input: unknown): T {
  const result = schema.safeParse(input);
  if (!result.success)
    throw new MedusaError(MedusaError.Types.INVALID_DATA, result.error.message);
  return result.data;
}
function notFound(): never {
  throw new MedusaError(MedusaError.Types.NOT_FOUND, "Company cart not found");
}
const adminCartFields = [
  "id",
  "email",
  "created_at",
  "updated_at",
  "completed_at",
  "currency_code",
  "total",
  "subtotal",
  "item_subtotal",
  "shipping_subtotal",
  "discount_total",
  "shipping_total",
  "tax_total",
  "customer_id",
  "customer.id",
  "customer.email",
  "customer.first_name",
  "customer.last_name",
  "items.*",
  "items.variant.*",
  "items.variant.product.*",
  "shipping_address.*",
  "billing_address.*",
];
async function cartProjection(req: MedusaRequest, ctx: any) {
  const { data } = await req.scope
    .resolve(ContainerRegistrationKeys.QUERY)
    .graph({
      entity: "cart",
      fields: [...adminCartFields, "items.variant.options.value", "items.subtotal", "items.total", "items.tax_total", "items.discount_total"],
      filters: { id: ctx.cart_id },
    });
  const cart: any = data.find((row: any) => row.id === ctx.cart_id);
  if (!cart) notFound();
  const svc = core(req.scope);
  const canReadBuyer = !!ctx.customer_id && await cartDetailAllows(req, "customer");
  const [purchase_state, holds, buyerResult, checkout, latestAction, transferRequest] = await Promise.all([
    getCartPurchaseState(req.scope, ctx.cart_id),
    svc.listCartHolds({ cart_id: ctx.cart_id }, { take: 1 }),
    canReadBuyer ? req.scope.resolve(ContainerRegistrationKeys.QUERY).graph({
      entity: "customer", fields: ["id", "first_name", "last_name", "email"],
      filters: { id: ctx.customer_id }, pagination: { take: 1 },
    }) : Promise.resolve({ data: [] }),
    cartCheckoutFact(req, ctx.cart_id, ctx.company_id),
    svc.listCartActivities({ cart_id: ctx.cart_id, company_id: ctx.company_id }, { take: 1, order: { occurred_at: "DESC", id: "DESC" } }),
    cartTransferRequestFact(req, ctx.company_id, ctx.cart_id),
  ]);
  const person = buyerResult.data.find((row: any) => row.id === ctx.customer_id);
  const buyer = person ? { id: person.id, first_name: person.first_name ?? null, last_name: person.last_name ?? null, email: person.email ?? null } : null;
  const activity = cartMilestones(cart, { customer_id: canReadBuyer ? ctx.customer_id : null, origin: ctx.origin }, holds.find(hold => hold.cart_id === ctx.cart_id), checkout);
  // Cart read retains native checkout fields (email/customer/addresses).
  // customer:read protects the separate immutable Buyer profile expansion.
  return {
    ...cart,
    company: await core(req.scope).retrieveCompany(ctx.company_id),
    company_id: ctx.company_id,
    purchase_state,
    contact: cart.email ?? cart.customer?.email ?? null,
    buyer,
    creator: ctx.origin === "store" ? buyer : null,
    activity: transferRequest ? [...activity, transferRequest].sort((a, b) => b.at.localeCompare(a.at)) : activity,
    last_activity_at: [activity[0]?.at, latestAction[0]?.occurred_at ? new Date(latestAction[0].occurred_at).toISOString() : null].filter(Boolean).sort().at(-1) ?? null,
    checkout,
  };
}
export async function cartsCollection(req: MedusaRequest, res: MedusaResponse) {
  const input = parse(
    listSchema.pick({ offset: true, limit: true, company_id: true, q: true, order: true }),
    req.query,
  );
  const filters: any = input.company_id ? { company_id: input.company_id } : {};
  const live = raw(
    (alias) =>
      `exists (select 1 from cart c where c.id = ${alias}.cart_id and c.deleted_at is null)`,
  );
  filters[live.toString()] = [];
  if (input.q) {
    const term = `%${input.q.replace(/[\\%_]/g, "\\$&")}%`;
    const predicate = raw(
      (alias) =>
        `(${alias}.cart_id ilike ? or exists (select 1 from b2b_company company where company.id = ${alias}.company_id and company.deleted_at is null and company.name ilike ?) or exists (
          select 1 from cart c left join customer buyer on buyer.id = c.customer_id and buyer.deleted_at is null
          where c.id = ${alias}.cart_id and c.deleted_at is null and (
            c.email ilike ? or buyer.email ilike ? or buyer.first_name ilike ? or buyer.last_name ilike ?
            or concat_ws(' ', buyer.first_name, buyer.last_name) ilike ?
          )
        ))`,
      [term, term, term, term, term, term, term],
    );
    filters[predicate.toString()] = [];
  }
  let contexts: any[], count: number;
  if (input.order) {
    // Sort the actual Cart timestamps in SQL before paging; Context timestamps
    // describe attribution and must never impersonate a Cart's Updated value.
    const database = req.scope.resolve(ContainerRegistrationKeys.PG_CONNECTION);
    const selected = database("b2b_cart_context as ctx")
      .innerJoin("cart as c", "c.id", "ctx.cart_id")
      .whereNull("ctx.deleted_at").whereNull("c.deleted_at");
    if (input.company_id) selected.where("ctx.company_id", input.company_id);
    const portfolio = salesCompanySql(req.scope, "ctx.company_id");
    if (portfolio) selected.whereRaw(portfolio.sql, portfolio.bindings as any[]);
    else if (hasSalesSelection(req.scope)) selected.whereRaw("false");
    if (input.q) {
      const term = `%${input.q.replace(/[\\%_]/g, "\\$&")}%`;
      selected.whereRaw(`(ctx.cart_id ilike ? or exists (select 1 from b2b_company company where company.id=ctx.company_id and company.deleted_at is null and company.name ilike ?) or exists (
        select 1 from customer buyer where buyer.id=c.customer_id and buyer.deleted_at is null and (
          buyer.email ilike ? or buyer.first_name ilike ? or buyer.last_name ilike ? or concat_ws(' ',buyer.first_name,buyer.last_name) ilike ?
        )) or c.email ilike ?)`, [term,term,term,term,term,term,term]);
    }
    const [{ total }] = await selected.clone().countDistinct("ctx.id as total");
    count = Number(total);
    contexts = await selected.clone().select("ctx.*")
      .orderBy(`c.${input.order.replace(/^-/, "")}`, input.order.startsWith("-") ? "desc" : "asc")
      .orderBy("c.id", "asc").limit(input.limit).offset(input.offset);
  } else {
    // Retain the existing default order for callers which did not request a sort.
    [contexts, count] = await core(req.scope).listAndCountCartContexts(
      withSalesFilter(req.scope, filters, "owned"),
      { skip: input.offset, take: input.limit, order: { created_at: "DESC", id: "ASC" } },
    );
  }
  let carts: Record<string, unknown>[] = [];
  if (contexts.length) {
    const svc = core(req.scope);
    const cartIds = [...new Set(contexts.map((ctx) => ctx.cart_id))];
    const companyIds = [...new Set(contexts.map((ctx) => ctx.company_id))];
    // Each batch explicitly covers the page; native and DML defaults may be smaller.
    const [{ data }, companies, holds, actions] = await Promise.all([
      req.scope.resolve(ContainerRegistrationKeys.QUERY).graph({
        entity: "cart",
        fields: adminCartFields,
        filters: { id: cartIds },
        pagination: { take: cartIds.length },
      }),
      svc.listCompanies({ id: companyIds }, { take: companyIds.length }),
      svc.listCartHolds({ cart_id: cartIds }, { take: cartIds.length }),
      req.scope.resolve(ContainerRegistrationKeys.PG_CONNECTION)("b2b_cart_activity")
        .whereIn(["cart_id", "company_id"], contexts.map(ctx => [ctx.cart_id, ctx.company_id]))
        .whereNull("deleted_at")
        .select("cart_id").max("occurred_at as at").groupBy("cart_id"),
    ]);
    const cartsById = new Map(data.map((cart: any) => [cart.id, cart]));
    const companiesById = new Map(
      companies.map((company) => [company.id, company]),
    );
    const lastActions = new Map<string, string>();
    for (const action of actions) lastActions.set(action.cart_id, new Date(action.at).toISOString());
    const holdsByCartId = new Map(holds.map((hold) => [hold.cart_id, hold]));
    carts = contexts.map((ctx) => {
      const cart: any = cartsById.get(ctx.cart_id);
      const company = companiesById.get(ctx.company_id);
      // A concurrent deletion must fail the page instead of returning partial rows.
      if (!cart || !company) notFound();
      const hold = holdsByCartId.get(ctx.cart_id);
      const state = cartPurchaseState(hold);
      return {
        ...cart,
        company,
        company_id: ctx.company_id,
        last_activity_at: [cartMilestones(cart, ctx, hold)[0]?.at, lastActions.get(ctx.cart_id)].filter(Boolean).sort().at(-1) ?? null,
        purchase_state: {
          cart_id: ctx.cart_id,
          state,
          company_id: state === "open" ? null : hold!.company_id,
          holder_module: state === "open" ? null : hold!.holder_module,
          holder_ref: state === "open" ? null : hold!.holder_ref,
        } satisfies CartPurchaseStateDTO,
        contact: cart.email ?? cart.customer?.email ?? null,
      };
    });
  }
  return res.json({ carts, count, offset: input.offset, limit: input.limit });
}
export async function cartDetail(req: MedusaRequest, res: MedusaResponse) {
  const [ctx] = await core(req.scope).listCartContexts(
    withSalesFilter(req.scope, { cart_id: req.params.id }, "owned"),
    { take: 1 },
  );
  if (!ctx || ctx.cart_id !== req.params.id) notFound();
  return res.json({ cart: await cartProjection(req, ctx) });
}

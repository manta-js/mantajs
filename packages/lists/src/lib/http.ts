import type {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http";
import { MedusaError, Modules } from "@medusajs/framework/utils";
import type { CustomerDTO, ICustomerModuleService } from "@medusajs/framework/types";
import { z } from "@medusajs/framework/zod";
import { assertGlobalAdminContext } from "@mantajs/core/lib/authorize-admin";
import { requireCompany, getCart, core } from "@mantajs/core/lib/context";
import { addCompanyCartLineItemsWorkflow } from "@mantajs/core/workflows";
import { addPersonalListToCartWorkflow } from "../workflows/personal-cart";
import { CartLineItemIntentError, executeCartLineItemIntent } from "@mantajs/core/lib/cart-line-item-intents";
import { authorizeListCartIntent, listCartIntentWorkflowId, resolveListCartIntentItems, type ListCartIntentInput } from "./cart-intents";
import {
  assertAccess,
  copyInput,
  identifier,
  ListsError,
  selectItems,
  validateList,
  type ListContext,
  type ListData,
} from "./policy";
import { getSettings, lists, setSettings } from "./settings";
type Req = AuthenticatedMedusaRequest;
const id = z.string().regex(/^[a-zA-Z0-9_-]{1,120}$/);
const name = z.string().trim().min(1).max(200);
const itemSchema = z
  .object({ variant_id: id, quantity: z.number().int().min(1).max(10000) })
  .strict();
const createSchema = z.object({ title: name }).strict();
const patchSchema = z.object({ title: name.optional() }).strict();
const copySchema = z.object({ title: name }).strict();
const cartSchema = z
  .object({ cart_id: id, item_ids: z.array(id).min(1).optional() })
  .strict();
const adminCreate = z
  .object({
    title: name,
    scope: z.enum(["personal", "company", "template"]),
    customer_id: id.nullable().optional(),
    company_id: id.nullable().optional(),
    published: z.boolean().optional(),
  })
  .strict();
function parse<T>(schema: z.ZodType<T>, input: unknown): T {
  const result = schema.safeParse(input);
  if (!result.success)
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      "Invalid Lists request",
    );
  return result.data;
}
export function boundary(
  fn: (req: Req, res: MedusaResponse) => Promise<unknown>,
) {
  return async (req: Req, res: MedusaResponse) => {
    try {
      return await fn(req, res);
    } catch (error) {
      if (error instanceof ListsError) {
        const type =
          error.kind === "invalid"
            ? MedusaError.Types.INVALID_DATA
            : error.kind === "not_found"
              ? MedusaError.Types.NOT_FOUND
              : MedusaError.Types.NOT_ALLOWED;
        throw new MedusaError(type, error.message);
      }
      throw error;
    }
  };
}
function adminBoundary(
  fn: (req: Req, res: MedusaResponse) => Promise<unknown>,
) {
  return boundary(async (req, res) => {
    assertGlobalAdminContext(req);
    await req.scope
      .resolve(Modules.USER)
      .retrieveUser(req.auth_context.actor_id);
    return fn(req, res);
  });
}
export async function context(
  req: Req,
  requireOwnedUsage = true,
): Promise<ListContext> {
  const { actor_id, actor_type } = req.auth_context ?? {};
  if (!actor_id || actor_type !== "customer")
    throw new MedusaError(
      MedusaError.Types.UNAUTHORIZED,
      "Customer authentication required",
    );
  // A native session can outlive a removed Customer.
  await req.scope.resolve(Modules.CUSTOMER).retrieveCustomer(actor_id);
  const settings = await getSettings(req.scope);
  const company = req.params.company_id;
  if (!company && req.query.context !== "personal")
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      "Select context=personal explicitly",
    );
  const ctx: ListContext = company
    ? {
        scope: "company",
        customer_id: actor_id,
        company_id: identifier(company),
      }
    : { scope: "personal", customer_id: actor_id };
  if (
    !settings.enabled ||
    (requireOwnedUsage &&
      !(ctx.scope === "company"
        ? settings.company_enabled
        : settings.personal_enabled))
  )
    throw new ListsError("disabled", "Lists usage is disabled");
  if (company) await requireCompany(req.scope, company, actor_id);
  return ctx;
}
function owner(ctx: ListContext) {
  return ctx.scope === "personal"
    ? {
        scope: "personal" as const,
        customer_id: ctx.customer_id,
        company_id: null,
      }
    : {
        scope: "company" as const,
        customer_id: null,
        company_id: ctx.company_id!,
      };
}
async function row(req: Req) {
  return lists(req.scope).retrieveSavedList(identifier(req.params.id), {
    relations: ["items"],
  });
}
async function authorized(req: Req, op: "read" | "write" = "read") {
  const ctx = await context(req, false);
  const list = await row(req);
  const settings = await getSettings(req.scope);
  if (
    !(list.scope === "template"
      ? settings.templates_enabled
      : list.scope === "company"
        ? settings.company_enabled
        : settings.personal_enabled)
  )
    throw new ListsError("disabled", "Lists usage is disabled");
  assertAccess(list, ctx, op);
  return { ctx, list };
}
function page(req: Req) {
  const schema = z.object({
    limit: z.coerce.number().int().min(1).max(100).default(50),
    offset: z.coerce.number().int().min(0).max(100000).default(0),
  });
  const p = parse(schema, req.query);
  return {
    take: p.limit,
    skip: p.offset,
    order: { created_at: "DESC" as const },
  };
}
export const collectionGet = boundary(async (req, res) => {
  const ctx = await context(req);
  const p = page(req);
  const [rows, count] = await lists(req.scope).listAndCountSavedLists(
    owner(ctx),
    p,
  );
  res.setHeader("Cache-Control", "private, no-store");
  return res.json({ lists: rows, count, limit: p.take, offset: p.skip });
});
export const collectionPost = boundary(async (req, res) => {
  const ctx = await context(req);
  const input = parse(createSchema, req.body);
  const list = await lists(req.scope).createSavedLists({
    ...owner(ctx),
    title: input.title,
    published: false,
  });
  return res.status(201).json({ list });
});
export const detailGet = boundary(async (req, res) => {
  const { list } = await authorized(req);
  res.setHeader("Cache-Control", "private, no-store");
  return res.json({ list });
});
export const detailPost = boundary(async (req, res) => {
  const { list } = await authorized(req, "write");
  const patch = parse(patchSchema, req.body);
  return res.json({
    list: await lists(req.scope).updateSavedLists({ id: list.id, ...patch }),
  });
});
export const detailDelete = boundary(async (req, res) => {
  const { list } = await authorized(req, "write");
  await lists(req.scope).softDeleteSavedLists(list.id);
  return res.json({ id: list.id, deleted: true });
});
export const itemsPost = boundary(async (req, res) => {
  const { list } = await authorized(req, "write");
  const input = parse(itemSchema, req.body);
  if (list.items.some((i) => i.variant_id === input.variant_id))
    throw new ListsError(
      "invalid",
      "Variant is already in this list; update its quantity",
    );
  return res
    .status(201)
    .json({
      item: await lists(req.scope).createSavedListItems({
        list_id: list.id,
        ...input,
      }),
    });
});
export const itemPost = boundary(async (req, res) => {
  const { list } = await authorized(req, "write");
  const input = parse(
    z.object({ quantity: z.number().int().min(1).max(10000) }).strict(),
    req.body,
  );
  const item = list.items.find((i) => i.id === identifier(req.params.item_id));
  if (!item) throw new ListsError("not_found", "List item not found");
  return res.json({
    item: await lists(req.scope).updateSavedListItems({
      id: item.id,
      ...input,
    }),
  });
});
export const itemDelete = boundary(async (req, res) => {
  const { list } = await authorized(req, "write");
  const item = list.items.find((i) => i.id === identifier(req.params.item_id));
  if (!item) throw new ListsError("not_found", "List item not found");
  await lists(req.scope).softDeleteSavedListItems(item.id);
  return res.json({ id: item.id, deleted: true });
});
export const copyPost = boundary(async (req, res) => {
  const { ctx, list } = await authorized(req);
  await context(req);
  const input = parse(copySchema, req.body);
  const copy = copyInput(list, ctx, input.title);
  return res
    .status(201)
    .json({
      list: await lists(req.scope).copySavedList(copy,list.items.map((i)=>({variant_id:i.variant_id,quantity:i.quantity}))),
    });
});
export const cartPost = boundary(async (req, res) => {
  const { ctx, list } = await authorized(req);
  const input = parse(cartSchema, req.body);
  const items = selectItems(list.items, input.item_ids);
  const cart = await getCart(req.scope, input.cart_id);
  const channels = (
    req as Req & { publishable_key_context?: { sales_channel_ids?: string[] } }
  ).publishable_key_context?.sales_channel_ids;
  if (!cart.sales_channel_id || !channels?.includes(cart.sales_channel_id))
    throw new ListsError("forbidden", "Cart sales channel is not available");
  if (ctx.scope === "company")
    await addCompanyCartLineItemsWorkflow(req.scope).run({
      input: {
        company_id: ctx.company_id!,
        customer_id: ctx.customer_id,
        cart_id: input.cart_id,
        items,
      },
    });
  else {
    await addPersonalListToCartWorkflow(req.scope).run({
      input: {
        cart_id: cart.id,
        customer_id: ctx.customer_id,
        sales_channel_ids: channels ?? [],
        items,
      },
    });
  }
  return res.json({ cart: await getCart(req.scope, input.cart_id) });
});
/** An explicit gesture uses this new endpoint; legacy /cart remains additive. */
export const cartIntentPost = boundary(async (req, res) => {
  res.setHeader("Cache-Control", "private, no-store");
  const { ctx, list } = await authorized(req);
  const data = parse(cartSchema.extend({ intent_id: z.string().uuid().transform(value => value.toLowerCase()) }), req.body);
  const channels = (req as Req & { publishable_key_context?: { sales_channel_ids?: string[] } }).publishable_key_context?.sales_channel_ids;
  const input: ListCartIntentInput = {
    schema_version: 1, intent_id: data.intent_id, cart_id: data.cart_id, actor_id: ctx.customer_id,
    scope: ctx.scope === "company" ? { type: "company", company_id: ctx.company_id! } : { type: "personal" },
    list_id: list.id, selected_item_ids: data.item_ids ? [...data.item_ids].sort() : null,
    sales_channel_ids: [...new Set(channels ?? [])].sort(),
    items: resolveListCartIntentItems(list.items, data.item_ids),
  };
  try {
    await authorizeListCartIntent(req.scope, input);
    const intent = await executeCartLineItemIntent(req.scope, listCartIntentWorkflowId, input);
    if (intent.status === "pending") return res.status(202).json(intent);
    return res.status(200).json({ ...intent, cart: await authorizeListCartIntent(req.scope, input) });
  } catch (error) {
    if (error instanceof CartLineItemIntentError) return res.status(error.status).json({ type: error.code, message: error.message });
    throw error;
  }
});
export const templatesGet = boundary(async (req, res) => {
  const ctx=await context(req, false);
  if(ctx.scope!=="company")throw new ListsError("not_found", "Product lists require a company workspace");
  if (!(await getSettings(req.scope)).templates_enabled)
    throw new ListsError("disabled", "Templates usage is disabled");
  const p = page(req);
  const [rows, count] = await lists(req.scope).listAndCountSavedLists(
    { scope: "template", published: true },
    p,
  );
  res.setHeader("Cache-Control", "private, no-store");
  return res.json({ lists: rows, count, limit: p.take, offset: p.skip });
});
// Native RBAC middleware authenticates and authorizes every Admin call before these handlers.
export const adminGet = adminBoundary(async (req, res) => {
  const query = parse(z.object({
    limit: z.coerce.number().int().min(1).max(100).default(20),
    offset: z.coerce.number().int().min(0).max(100000).default(0),
    q: z.string().trim().max(200).optional(),
    scope: z.enum(["personal", "company", "template"]).optional(),
    published: z.enum(["true", "false"]).optional(),
    company_id: id.optional(),
    customer_id: id.optional(),
    order: z.enum(["title", "-title", "scope", "-scope", "published", "-published", "created_at", "-created_at", "updated_at", "-updated_at"]).default("-created_at"),
  }), req.query);
  const { limit, offset, q, order, published, ...ownership } = query;
  const pattern = q ? `%${q.replace(/[\\%_]/g, "\\$&")}%` : undefined;
  const filter = {
    ...ownership,
    ...(published !== undefined ? { published: published === "true" } : {}),
    ...(pattern ? { $or: [{ title: { $ilike: pattern } }, { id: { $ilike: pattern } }] } : {}),
  };
  const sort = order.startsWith("-") ? order.slice(1) : order;
  const [rows, count] = await lists(req.scope).listAndCountSavedLists(filter, {
    take: limit, skip: offset, relations: ["items"],
    order: { [sort]: order.startsWith("-") ? "DESC" : "ASC", id: "DESC" },
  });
  const customerIds = [...new Set(rows.flatMap(list => list.customer_id ? [list.customer_id] : []))];
  const companyIds = [...new Set(rows.flatMap(list => list.company_id ? [list.company_id] : []))];
  const customers = customerIds.length ? await req.scope.resolve(Modules.CUSTOMER).listCustomers({ id: customerIds }) : [];
  const companies = companyIds.length ? await core(req.scope).listCompanies({ id: companyIds }) : [];
  // Resolve only the variants referenced by this already-filtered page. One
  // native graph read serves every list; unknown/deleted references remain explicit.
  const variantIds = [...new Set(rows.flatMap(list => (list.items ?? []).map(item => item.variant_id)))];
  const variants: { id: string; product_id?: string | null }[] = variantIds.length
    ? (await req.scope.resolve("query").graph({ entity: "variant", filters: { id: variantIds }, fields: ["id", "product_id"] })).data
    : [];
  const parents = new Map(variants.map(variant => [variant.id, variant.product_id]));
  const enriched = rows.map(list => {
    const customer = customers.find((customer: { id: string }) => customer.id === list.customer_id);
    const company = companies.find(company => company.id === list.company_id);
    const productIds = (list.items ?? []).map(item => parents.get(item.variant_id));
    const productCount = productIds.every(value => typeof value === "string" && value.length > 0) ? new Set(productIds).size : null;
    return { ...list, product_count: productCount, reference_count: list.items?.length ?? 0, quantity_total: (list.items ?? []).reduce((total, item) => total + item.quantity, 0), owner_label: company?.name || (customer ? [customer.first_name, customer.last_name].filter(Boolean).join(" ") : null) || null };
  });
  return res.json({ lists: enriched, count, limit, offset });
});
export const adminPost = adminBoundary(async (req, res) => {
  const input = parse(adminCreate, req.body);
  const data = validateList({
    ...input,
    customer_id: input.customer_id ?? null,
    company_id: input.company_id ?? null,
    published: input.published ?? false,
  });
  if (data.customer_id)
    await req.scope
      .resolve(Modules.CUSTOMER)
      .retrieveCustomer(data.customer_id);
  if (data.company_id)
    await core(req.scope).retrieveCompany(data.company_id);
  return res
    .status(201)
    .json({ list: await lists(req.scope).createSavedLists(data) });
});
export const adminDetailGet = adminBoundary(async (req, res) => {
  const list = await row(req);
  const variantIds = list.items.map(item => item.variant_id);
  const [company] = list.company_id ? await core(req.scope).listCompanies({ id: list.company_id }) : [];
  const [customer] = list.customer_id ? await req.scope.resolve(Modules.CUSTOMER).listCustomers({ id: list.customer_id }) : [];
  const ownerLabel = company?.name || (customer ? [customer.first_name, customer.last_name].filter(Boolean).join(" ") : null) || null;
  const variants = variantIds.length ? (await req.scope.resolve("query").graph({
    entity: "variant", filters: { id: variantIds },
    fields: ["id", "title", "sku", "product.id", "product.title", "product.thumbnail"],
  })).data : [];
  return res.json({ list: { ...list, owner_label: ownerLabel, items: list.items.map(item => ({
    ...item, variant: variants.find((variant: { id: string }) => variant.id === item.variant_id) ?? null,
  })) } });
});
export const adminDetailPost = adminBoundary(async (req, res) => {
  const list = await row(req);
  const patch = parse(
    z
      .object({ title: name.optional(), published: z.boolean().optional() })
      .strict(),
    req.body,
  );
  validateList({ ...list, ...patch });
  return res.json({
    list: await lists(req.scope).updateSavedLists({ id: list.id, ...patch }),
  });
});
export const adminDetailDelete = adminBoundary(async (req, res) => {
  const list = await row(req);
  await lists(req.scope).softDeleteSavedLists(list.id);
  return res.json({ id: list.id, deleted: true });
});
export const adminItemsPost = adminBoundary(async (req, res) => {
  const list = await row(req);
  const input = parse(itemSchema, req.body);
  if (list.items.some((i) => i.variant_id === input.variant_id))
    throw new ListsError(
      "invalid",
      "Variant is already in this list; update its quantity",
    );
  return res
    .status(201)
    .json({
      item: await lists(req.scope).createSavedListItems({
        list_id: list.id,
        ...input,
      }),
    });
});
export const adminItemPost = adminBoundary(async (req, res) => {
  const list = await row(req);
  const input = parse(
    z.object({ quantity: z.number().int().min(1).max(10000) }).strict(),
    req.body,
  );
  const item = list.items.find((i) => i.id === identifier(req.params.item_id));
  if (!item) throw new ListsError("not_found", "List item not found");
  return res.json({
    item: await lists(req.scope).updateSavedListItems({
      id: item.id,
      ...input,
    }),
  });
});
export const adminItemDelete = adminBoundary(async (req, res) => {
  const list = await row(req);
  const item = list.items.find((i) => i.id === identifier(req.params.item_id));
  if (!item) throw new ListsError("not_found", "List item not found");
  await lists(req.scope).softDeleteSavedListItems(item.id);
  return res.json({ id: item.id, deleted: true });
});
export const settingsGet = adminBoundary(async (req, res) =>
  res.json({ settings: await getSettings(req.scope) }),
);
export const settingsPost = adminBoundary(async (req, res) => {
  const patch = parse(
    z
      .object({
        enabled: z.boolean().optional(),
        personal_enabled: z.boolean().optional(),
        company_enabled: z.boolean().optional(),
        templates_enabled: z.boolean().optional(),
      })
      .strict(),
    req.body,
  );
  await setSettings(req.scope, patch);
  return res.json({ settings: await getSettings(req.scope) });
});


// Lists personal ownership is a Customer identity, including Customers also used
// as Buyers. This minimal directory does not change Core's scoped directories.
const personalOwnerFields = ["id", "first_name", "last_name"] as const;
function personalOwner(customer: Pick<CustomerDTO, "id" | "first_name" | "last_name">) {
  return { id: customer.id, first_name: customer.first_name ?? null, last_name: customer.last_name ?? null };
}
export const adminPersonalOwnersGet = adminBoundary(async (req, res) => {
  res.setHeader("Cache-Control", "private, no-store");
  const { q, limit, offset } = parse(z.object({
    q: z.string().trim().max(200).optional(),
    limit: z.coerce.number().int().min(1).max(100).default(20),
    offset: z.coerce.number().int().min(0).max(100000).default(0),
  }).strict(), req.query);
  const customers = req.scope.resolve<ICustomerModuleService>(Modules.CUSTOMER);
  const [rows, count] = await customers.listAndCountCustomers(q ? { q } : {}, {
    select: [...personalOwnerFields], take: limit, skip: offset,
    order: { first_name: "ASC", last_name: "ASC", id: "ASC" },
  });
  return res.json({ customers: rows.map(personalOwner), count, limit, offset });
});
export const adminPersonalOwnerGet = adminBoundary(async (req, res) => {
  res.setHeader("Cache-Control", "private, no-store");
  const customerId = parse(id, req.params.customer_id);
  const customer = await req.scope.resolve<ICustomerModuleService>(Modules.CUSTOMER)
    .retrieveCustomer(customerId, { select: [...personalOwnerFields] });
  return res.json({ customer: personalOwner(customer) });
});

import { allowStripeHandoff, stripeProvider } from "./stripe-projection";
import { storeCompanyId } from "../extensions/store-company";
import { companyDetailsInput, storeCompanyIdentity, storeBillingDetails } from "./company-details";
import { companyCapabilities, companyRole } from "./company-roles";
import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import {
  ContainerRegistrationKeys,
  Modules,
  MedusaError,
} from "@medusajs/framework/utils";
import { z } from "@medusajs/framework/zod";
import { createCartWorkflow } from "@medusajs/medusa/core-flows";
import {
  core,
  requireCompany,
  requireCart,
  getCart,
  fail,
  pagination,
  companyAddresses as companyAddressData,
} from "./context";
import {
  selectCompanyOrders,
  readCompanyOrder,
  selectCompanyCarts,
} from "../steps/company-resources";
import { addCompanyCartLineItemsWorkflow } from "../workflows/company-add-line-item";
import { updateCompanyCartWorkflow } from "../workflows/company-update-cart";
import { updateCompanyCartPromotionsWorkflow } from "../workflows/company-cart-promotions";
import { updateCompanyCartLineItemWorkflow } from "../workflows/company-update-line-item";
import {
  addCompanyShippingMethodWorkflow,
  listCompanyShippingOptionsWorkflow,
} from "../workflows/company-shipping";
import { completeCompanyCartWorkflow } from "../workflows/company-checkout";
import {
  deleteCompanyCartItemsWorkflow,
  createCompanyCartPaymentWorkflow,
} from "../workflows/company-cart-mutations";
import {
  assertCartPurchasable,
  getCartPurchaseState,
  requirePurchasableCart,
} from "./cart-hold";
import { body } from "./admin";
import { companyCartItemsBody } from "./company-cart-items";
import {
  checkoutEmail,
  checkoutShippingAddress,
  checkoutUpdateSchema,
  assertCheckoutContact,
} from "./checkout-contact";
const actor = (req: MedusaRequest) =>
  (req as any).auth_context?.actor_id as string | undefined;
const id = z.string().min(1).max(100);
async function addressesFor(
  req: MedusaRequest,
  companyId: string,
  shippingId?: string,
) {
  return companyAddressData(req.scope, companyId, shippingId);
}
function allowedChannels(req: MedusaRequest, salesChannelId?: string) {
  const allowed = (req as any).publishable_key_context?.sales_channel_ids as
    string[] | undefined;
  if (!allowed?.length) fail("A scoped storefront key is required");
  if (salesChannelId && !allowed.includes(salesChannelId))
    fail("Sales channel not available");
  return salesChannelId ? [salesChannelId] : allowed;
}
export async function myCompanies(req: MedusaRequest, res: MedusaResponse) {
  const customerId = actor(req);
  if (!customerId) fail();
  const { limit, offset } = pagination(req.query);
  const buyers = await core(req.scope).listBuyers(
    { customer_id: customerId, active: true },
    { take: null, select: ["id", "company_id", "role"] },
  );
  const ids = buyers.map((buyer) => buyer.company_id);
  const [companies, count] = ids.length
    ? await core(req.scope).listAndCountCompanies(
        { id: ids, status: "active" },
        { take: limit, skip: offset, order: { name: "ASC", id: "ASC" } },
      )
    : [[], 0];
  const membershipByCompany=new Map(buyers.map(buyer=>[buyer.company_id,buyer]));
  return res.json({ companies:companies.map(company=>({
    ...storeCompanyIdentity(company),buyer_id:membershipByCompany.get(company.id)?.id,
    buyer_role:companyRole(membershipByCompany.get(company.id)?.role),
    buyer_capabilities:companyCapabilities(membershipByCompany.get(company.id)?.role),
  })), count, limit, offset });
}
export async function companyDetail(req: MedusaRequest, res: MedusaResponse) {
  return res.json({
    company: storeCompanyIdentity(await requireCompany(req.scope, storeCompanyId(req), actor(req), "company.read")),
  });
}
export async function updateCompanyDetails(req: MedusaRequest, res: MedusaResponse) {
  const customerId = actor(req);
  const company = await requireCompany(req.scope, storeCompanyId(req), customerId, "company.manage");
  const input = body(companyDetailsInput, req);
  const result = await core(req.scope).updateStoreCompanyDetails(company.id, input, {
    actor: { type: "customer", id: customerId! },
    origin: "store",
  });
  return res.json({
    company: storeCompanyIdentity(result.company),
    billing_address: storeBillingDetails(result.billing_address),
  });
}
export { listCompanyProducts as products } from "./company-catalog";
export async function createCart(req: MedusaRequest, res: MedusaResponse) {
  const company = await requireCompany(
    req.scope,
    storeCompanyId(req),
    actor(req),
    "carts.prepare",
  );
  const input = body(
    z
      .object({
        region_id: id,
        sales_channel_id: id,
        address_id: id.optional(),
        email: checkoutEmail.optional(),
        shipping_address: checkoutShippingAddress.optional(),
      })
      .strict(),
    req,
  );
  allowedChannels(req, input.sales_channel_id);
  const region = await req.scope
    .resolve(Modules.REGION)
    .retrieveRegion(input.region_id);
  if (region.currency_code !== company.currency_code)
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      "Company currency and region differ",
    );
  const customer = await req.scope
    .resolve(Modules.CUSTOMER)
    .retrieveCustomer(actor(req)!);
  const addresses = await addressesFor(req, company.id, input.address_id);
  const context = {
    company_id: company.id,
    customer_id: customer.id,
    company_name: company.name,
    origin: "store",
  };
  const { result } = await createCartWorkflow(req.scope).run({
    input: {
      ...input,
      address_id: undefined,
      ...addresses,
      shipping_address: {
        ...addresses.shipping_address,
        ...input.shipping_address,
      },
      customer_id: customer.id,
      email: input.email ?? "",
      metadata: { b2b_context: context },
      additional_data: { b2b: context },
    } as any,
  });
  return res.status(201).json({ cart: await getCart(req.scope, result.id) });
}
export async function cart(req: MedusaRequest, res: MedusaResponse) {
  let cart = await requireCart(
    req.scope,
    storeCompanyId(req),
    req.params.cart_id,
    actor(req),
  );
  if (req.method === "POST") {
    await assertCartPurchasable(req.scope, cart.id);
    const input = body(checkoutUpdateSchema, req);
    const addresses = input.address_id
      ? await addressesFor(req, storeCompanyId(req), input.address_id)
      : undefined;
    // The workflow merges transaction changes with the persisted address under
    // the cart lock. Only an explicit Company address selection replaces fields.
    const shippingFields = addresses?.shipping_address ?? {};
    await updateCompanyCartWorkflow(req.scope).run({
      input: {
        company_id: storeCompanyId(req),
        customer_id: actor(req)!,
        cart_id: cart.id,
        update: {
          ...(input.email !== undefined ? { email: input.email } : {}),
          ...(addresses ? { billing_address: addresses.billing_address } : {}),
          ...(addresses || input.shipping_address
            ? {
                shipping_address: {
                  ...shippingFields,
                  ...input.shipping_address,
                },
              }
            : {}),
        },
      },
    });
    cart = await getCart(req.scope, cart.id);
  }
  // Only the state string reaches the Store; the holder stays server-side.
  const { state } = await getCartPurchaseState(req.scope, cart.id);
  return res.json({ cart: { ...cart, b2b_purchase_state: state } });
}
export async function addItem(req: MedusaRequest, res: MedusaResponse) {
  const cart = await requirePurchasableCart(
    req.scope,
    storeCompanyId(req),
    req.params.cart_id,
    actor(req),
  );
  const { items } = body(companyCartItemsBody, req);
  allowedChannels(req, cart.sales_channel_id);
  await addCompanyCartLineItemsWorkflow(req.scope).run({
    input: {
      company_id: storeCompanyId(req),
      customer_id: actor(req)!,
      cart_id: cart.id,
      items,
    },
  });
  return res.json({ cart: await getCart(req.scope, cart.id) });
}
export async function item(req: MedusaRequest, res: MedusaResponse) {
  const cart = await requirePurchasableCart(
    req.scope,
    storeCompanyId(req),
    req.params.cart_id,
    actor(req),
  );
  if (!cart.items?.some((i: any) => i.id === req.params.line_id))
    fail("Line item not in this cart");
  if (req.method === "DELETE")
    // Re-checked under the cart_id lock by the workflow.
    await deleteCompanyCartItemsWorkflow(req.scope).run({
      input: {
        company_id: storeCompanyId(req),
        cart_id: cart.id,
        customer_id: actor(req)!,
        ids: [req.params.line_id],
      },
    });
  else {
    const { quantity } = body(
      z.object({ quantity: z.number().int().min(1).max(10000) }).strict(),
      req,
    );
    await updateCompanyCartLineItemWorkflow(req.scope).run({
      input: {
        company_id: storeCompanyId(req),
        customer_id: actor(req)!,
        cart_id: cart.id,
        item_id: req.params.line_id,
        update: { quantity },
      },
    });
  }
  return res.json({ cart: await getCart(req.scope, cart.id) });
}
export async function shipping(req: MedusaRequest, res: MedusaResponse) {
  const cart = await requirePurchasableCart(
    req.scope,
    storeCompanyId(req),
    req.params.cart_id,
    actor(req),
  );
  const { option_id } = body(z.object({ option_id: id }).strict(), req);
  await addCompanyShippingMethodWorkflow(req.scope).run({
    input: {
      company_id: storeCompanyId(req),
      customer_id: actor(req)!,
      cart_id: cart.id,
      options: [{ id: option_id }],
    },
  });
  return res.json({ cart: await getCart(req.scope, cart.id) });
}
export async function payment(req: MedusaRequest, res: MedusaResponse) {
  const cart = await requirePurchasableCart(
    req.scope,
    storeCompanyId(req),
    req.params.cart_id,
    actor(req),
  );
  assertCheckoutContact(cart);
  const { provider_id, data, expected_cart_updated_at } = body(
    z
      .object({
        provider_id: id,
        data: z.record(z.string(), z.unknown()).optional(),
        expected_cart_updated_at:z.string().datetime({offset:true}).optional(),
      })
      .strict(),
    req,
  );
  // Refresh, collection and session run under one cart_id lock and re-check it.
  if (provider_id === stripeProvider && data && Object.keys(data).length)
    fail("Submit card details directly to Stripe");
  const { result } = await createCompanyCartPaymentWorkflow(req.scope).run({
    input: {
      company_id: storeCompanyId(req),
      cart_id: cart.id,
      customer_id: actor(req)!,
      provider_id,
      data,
      expected_cart_updated_at,
    },
  });
  if (provider_id === stripeProvider) allowStripeHandoff(res, result.id);
  const updated = await getCart(req.scope, cart.id);
  return res.json({
    cart: updated,
    payment_collection: updated.payment_collection,
  });
}
export const orderFields = [
  "id",
  "display_id",
  "customer_id",
  "email",
  "currency_code",
  "total",
  "subtotal",
  "tax_total",
  "shipping_total",
  "status",
  "created_at",
  "metadata",
  "items.*",
  "shipping_address.*",
  "billing_address.*",
  "payment_collections.*",
  "payment_collections.payments.*",
];
export async function complete(req: MedusaRequest, res: MedusaResponse) {
  body(z.object({}).strict(), req);
  const { result } = await completeCompanyCartWorkflow(req.scope).run({
    input: {
      company_id: storeCompanyId(req),
      cart_id: req.params.cart_id,
      customer_id: actor(req)!,
    },
  });
  return res.json({
    order: await readCompanyOrder(
      req.scope,
      storeCompanyId(req),
      result.id,
      actor(req),
      orderFields,
    ),
  });
}
export async function orders(req: MedusaRequest, res: MedusaResponse) {
  await requireCompany(req.scope, storeCompanyId(req), actor(req), "orders.read");
  return res.json(
    await selectCompanyOrders(
      req.scope,
      storeCompanyId(req),
      req.query,
      orderFields,
    ),
  );
}
export async function order(req: MedusaRequest, res: MedusaResponse) {
  await requireCompany(req.scope, storeCompanyId(req), actor(req), "orders.read");
  return res.json({
    order: await readCompanyOrder(
      req.scope,
      storeCompanyId(req),
      req.params.order_id,
      actor(req),
      orderFields,
    ),
  });
}
export async function carts(req: MedusaRequest, res: MedusaResponse) {
  await requireCompany(req.scope, storeCompanyId(req), actor(req), "carts.prepare");
  return res.json(
    await selectCompanyCarts(req.scope, storeCompanyId(req), req.query),
  );
}
export async function promotions(req: MedusaRequest, res: MedusaResponse) {
  const cart = await requirePurchasableCart(
    req.scope,
    storeCompanyId(req),
    req.params.cart_id,
    actor(req),
  );
  const input = body(
    z
      .object({
        promo_codes: z.array(z.string().trim().min(1)).max(50),
        action: z.enum(["add", "remove", "replace"]).default("add"),
      })
      .strict(),
    req,
  );
  const { result } = await updateCompanyCartPromotionsWorkflow(req.scope).run({
    input: {
      company_id: storeCompanyId(req),
      customer_id: actor(req)!,
      cart_id: cart.id,
      ...input,
      force_refresh_payment_collection: true,
    } as any,
  });
  return res.json({
    cart: await getCart(req.scope, cart.id),
    ...(result || {}),
  });
}
export async function shippingOptions(req: MedusaRequest, res: MedusaResponse) {
  const cart = await requireCart(
    req.scope,
    storeCompanyId(req),
    req.params.cart_id,
    actor(req),
  );
  const { result } = await listCompanyShippingOptionsWorkflow(req.scope).run({
    input: {
      company_id: storeCompanyId(req),
      customer_id: actor(req)!,
      cart_id: cart.id,
    },
  });
  return res.json({ shipping_options: result });
}

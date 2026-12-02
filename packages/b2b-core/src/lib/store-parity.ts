import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { z } from "@medusajs/framework/zod";
import {
  ContainerRegistrationKeys,
  ChangeActionType,
} from "@medusajs/framework/utils";
import {
  createAndCompleteReturnOrderWorkflow,
  requestOrderTransferWorkflow,
  acceptOrderTransferWorkflow,
  declineOrderTransferRequestWorkflow,
  cancelOrderTransferRequestWorkflow,
  listShippingOptionsForCartWorkflow,
  calculateShippingOptionsPricesWorkflow,
} from "@medusajs/medusa/core-flows";
import { StorePostReturnsReqSchema } from "@medusajs/medusa/api/store/returns/validators";
import { StoreUpdateCartCustomer } from "@medusajs/medusa/api/store/carts/validators";
import { StoreCalculateShippingOptionPrice } from "@medusajs/medusa/api/store/shipping-options/validators";
import { defaultStoreShippingOptionsFields } from "@medusajs/medusa/api/store/shipping-options/query-config";
import {
  StoreCreatePaymentCollection,
  StoreUpdatePaymentSession,
} from "@medusajs/medusa/api/store/payment-collections/validators";
import {
  StoreRequestOrderTransfer,
  StoreAcceptOrderTransfer,
  StoreDeclineOrderTransferRequest,
} from "@medusajs/medusa/api/store/orders/validators";
import { body } from "./admin";
import type { B2BAudit } from "../extensions/events";
import { fail, getCart, requireCart, requireCompany } from "./context";
import { readCompanyOrder } from "../steps/company-resources";
import { orderFields } from "./store";
import { attachCompanyCartCustomerWorkflow } from "../workflows/company-cart-customer";
import {
  updateCompanyCartTaxesWorkflow,
  updateCompanyPaymentSessionWorkflow,
  createCompanyPaymentCollectionWorkflow,
} from "../workflows/company-cart-mutations";
import { assertCartPaymentSession, requirePurchasableCart } from "./cart-hold";

const actor = (req: MedusaRequest) =>
  (req as any).auth_context?.actor_id as string | undefined;
const storeAudit = (req: MedusaRequest): B2BAudit => {
  const id = actor(req);
  return id
    ? { actor: { type: "customer", id }, origin: "store" }
    : { origin: "store" };
};
const emptyBody = z.object({}).strict();

export { assertCartPaymentSession };

export async function taxes(req: MedusaRequest, res: MedusaResponse) {
  body(emptyBody, req);
  await requirePurchasableCart(
    req.scope,
    req.params.company_id,
    req.params.cart_id,
    actor(req),
  );
  // Re-checked under the cart_id lock by the workflow.
  await updateCompanyCartTaxesWorkflow(req.scope).run({
    input: {
      company_id: req.params.company_id,
      cart_id: req.params.cart_id,
      customer_id: actor(req)!,
    },
  });
  return res.json({ cart: await getCart(req.scope, req.params.cart_id) });
}

export async function updatePaymentSession(
  req: MedusaRequest,
  res: MedusaResponse,
) {
  const input = body(StoreUpdatePaymentSession, req);
  const cart = await requirePurchasableCart(
    req.scope,
    req.params.company_id,
    req.params.cart_id,
    actor(req),
  );
  assertCartPaymentSession(
    cart,
    req.params.session_id,
    req.params.payment_collection_id,
  );
  // Session ownership and purchase state are re-checked under the cart_id lock.
  await updateCompanyPaymentSessionWorkflow(req.scope).run({
    input: {
      company_id: req.params.company_id,
      cart_id: cart.id,
      customer_id: actor(req)!,
      payment_session_id: req.params.session_id,
      payment_collection_id: req.params.payment_collection_id,
      client_data: input.client_data,
    },
  });
  const refreshed = await getCart(req.scope, req.params.cart_id);
  return res.json({
    cart: refreshed,
    payment_collection: refreshed.payment_collection,
  });
}

async function ownedOrder(req: MedusaRequest, orderId = req.params.order_id) {
  // Explicit auth is required: readCompanyOrder's optional actor also serves privileged backend callers.
  await requireCompany(req.scope, req.params.company_id, actor(req));
  return readCompanyOrder(
    req.scope,
    req.params.company_id,
    orderId,
    actor(req),
    orderFields,
  );
}

export async function createReturn(req: MedusaRequest, res: MedusaResponse) {
  const input = body(StorePostReturnsReqSchema.strict(), req);
  await ownedOrder(req, input.order_id);
  const { result } = await createAndCompleteReturnOrderWorkflow(req.scope).run({
    input: {
      ...input,
      created_by: actor(req),
    },
  });
  return res.status(200).json({ return: result });
}

/** A native customer transfer changes contact ownership only. Company attribution/provenance is untouched. */
export async function requestTransfer(req: MedusaRequest, res: MedusaResponse) {
  const input = body(StoreRequestOrderTransfer.strict(), req);
  await ownedOrder(req);
  await requestOrderTransferWorkflow(req.scope).run({
    input: {
      order_id: req.params.order_id,
      customer_id: actor(req)!,
      logged_in_user: actor(req)!,
      ...input,
    },
  });
  return res.json({ order: await ownedOrder(req) });
}

export async function requireActiveTransferTarget(req: MedusaRequest) {
  const { data } = await req.scope
    .resolve(ContainerRegistrationKeys.QUERY)
    .graph({
      entity: "order_change",
      fields: ["id", "change_type", "actions.action", "actions.reference_id"],
      filters: {
        order_id: req.params.order_id,
        status: ["pending", "requested"],
      },
    });
  const change = (data as any[]).find(
    (change) => change.change_type === "transfer",
  );
  const targetId = change?.actions?.find(
    (action: any) => action.action === ChangeActionType.TRANSFER_CUSTOMER,
  )?.reference_id;
  if (!targetId) fail("No active company order transfer");
  await requireCompany(req.scope, req.params.company_id, targetId);
}

export async function acceptTransfer(req: MedusaRequest, res: MedusaResponse) {
  const input = body(StoreAcceptOrderTransfer.strict(), req);
  await ownedOrder(req);
  await requireActiveTransferTarget(req);
  await acceptOrderTransferWorkflow(req.scope).run({
    input: { order_id: req.params.order_id, ...input },
  });
  return res.json({ order: await ownedOrder(req) });
}

export async function declineTransfer(req: MedusaRequest, res: MedusaResponse) {
  const input = body(StoreDeclineOrderTransferRequest.strict(), req);
  await ownedOrder(req);
  await declineOrderTransferRequestWorkflow(req.scope).run({
    input: { order_id: req.params.order_id, ...input },
  });
  return res.json({ order: await ownedOrder(req) });
}

export async function cancelTransfer(req: MedusaRequest, res: MedusaResponse) {
  body(emptyBody, req);
  await ownedOrder(req);
  await cancelOrderTransferRequestWorkflow(req.scope).run({
    input: {
      order_id: req.params.order_id,
      logged_in_user_id: actor(req)!,
      actor_type: "customer",
    },
  });
  return res.json({ order: await ownedOrder(req) });
}

import { StoreCreateCustomerAddress } from "@medusajs/medusa/api/store/customers/validators";
import { core, pagination } from "./context";
import { MedusaError } from "@medusajs/framework/utils";
const companyAddressInput = StoreCreateCustomerAddress.extend({
  kind: z.enum(["billing", "shipping"]).optional(),
  label: z.string().trim().min(1).max(100).optional(),
}).strict();
const addressFields = [
  "first_name",
  "last_name",
  "company",
  "address_1",
  "address_2",
  "city",
  "postal_code",
  "country_code",
  "province",
  "phone",
] as const;
const nullableAddressFields = new Set(["address_2", "province", "phone"]);
const invalidAddress = (message: string): never => {
  throw new MedusaError(MedusaError.Types.INVALID_DATA, message);
};

export function projectCompanyAddress(company: any, address: any) {
  return {
    ...address,
    address_name: address.label,
    metadata: address.metadata ?? null,
    is_default_billing: address.kind === "billing",
    is_default_shipping: address.is_default_shipping === true,
  };
}
async function addressOwner(req: MedusaRequest) {
  const company = await requireCompany(
    req.scope,
    req.params.company_id,
    actor(req),
  );
  const [address] = await core(req.scope).listCompanyAddresses({
    company_id: company.id,
    id: req.params.address_id,
  });
  if (!address)
    throw new MedusaError(
      MedusaError.Types.NOT_FOUND,
      "Address not found in this company",
    );
  return { company, address };
}
export async function createCompanyAddress(
  req: MedusaRequest,
  res: MedusaResponse,
) {
  const company = await requireCompany(
    req.scope,
    req.params.company_id,
    actor(req),
  );
  const input = body(companyAddressInput, req);
  const kind =
    input.kind ?? (input.is_default_billing ? "billing" : "shipping");
  if (input.is_default_billing === true && kind !== "billing")
    invalidAddress("The default billing address must use kind billing");
  if (input.is_default_billing === false && kind === "billing")
    invalidAddress(
      "Company billing is always the single default billing address",
    );
  const values: Record<string, any> = {
    kind,
    label:
      input.label ??
      input.address_name ??
      (kind === "billing" ? "Billing" : "Shipping"),
  };
  for (const field of addressFields)
    values[field] =
      input[field] ?? (nullableAddressFields.has(field) ? null : "");
  if (input.metadata !== undefined) values.metadata = input.metadata;
  if (input.is_default_shipping !== undefined)
    values.is_default_shipping = input.is_default_shipping;
  const address = await core(req.scope).saveCompanyStoreAddress(
    company.id,
    values,
    undefined,
    storeAudit(req),
  );
  return res
    .status(201)
    .json({ address: projectCompanyAddress(company, address), company });
}
export async function companyAddress(req: MedusaRequest, res: MedusaResponse) {
  const { company, address } = await addressOwner(req);
  if (req.method === "GET")
    return res.json({ address: projectCompanyAddress(company, address) });
  if (req.method === "DELETE") {
    if (address.kind === "billing")
      invalidAddress("Edit the company billing address instead of deleting it");
    await core(req.scope).removeCompanyStoreAddress(
      company.id,
      address.id,
      storeAudit(req),
    );
    return res.json({
      id: address.id,
      object: "address",
      deleted: true,
      parent: company,
    });
  }
  const input = body(companyAddressInput, req);
  const kind = input.kind ?? address.kind;
  if (
    kind !== address.kind ||
    (input.is_default_billing !== undefined &&
      input.is_default_billing !== (kind === "billing"))
  )
    invalidAddress(
      "Edit the single billing record directly; address kind cannot be reassigned",
    );
  const values: Record<string, any> = {};
  for (const field of addressFields)
    if (input[field] !== undefined)
      values[field] =
        input[field] ?? (nullableAddressFields.has(field) ? null : "");
  if (input.label !== undefined || input.address_name !== undefined)
    values.label = input.label ?? input.address_name ?? "";
  if (input.metadata !== undefined) values.metadata = input.metadata;
  if (input.is_default_shipping !== undefined)
    values.is_default_shipping = input.is_default_shipping;
  const updatedAddress = await core(req.scope).saveCompanyStoreAddress(
    company.id,
    values,
    address.id,
    storeAudit(req),
  );
  return res.json({
    address: projectCompanyAddress(company, updatedAddress),
    company,
  });
}
export async function listCompanyAddresses(
  req: MedusaRequest,
  res: MedusaResponse,
) {
  const company = await requireCompany(
    req.scope,
    req.params.company_id,
    actor(req),
  );
  const { limit, offset } = pagination(req.query);
  const kind = req.query.kind;
  if (kind && kind !== "billing" && kind !== "shipping")
    invalidAddress("Unknown address kind");
  const filters: Record<string, any> = {
    company_id: company.id,
    ...(kind ? { kind } : {}),
  };
  for (const field of ["city", "country_code", "postal_code"])
    if (req.query[field] !== undefined) filters[field] = req.query[field];
  if (req.query.q)
    filters.$or = ["label", "first_name", "last_name", "address_1", "city"].map(
      (field) => ({ [field]: { $ilike: `%${String(req.query.q)}%` } }),
    );
  const [addresses, count] = await core(req.scope).listAndCountCompanyAddresses(
    filters,
    { take: limit, skip: offset, order: { created_at: "ASC", id: "ASC" } },
  );
  return res.json({
    addresses: addresses.map((address) =>
      projectCompanyAddress(company, address),
    ),
    count,
    limit,
    offset,
  });
}

/** Taking over a Company cart preserves its explicit transaction email. */
export async function attachCartCustomer(
  req: MedusaRequest,
  res: MedusaResponse,
) {
  body(StoreUpdateCartCustomer, req);
  // Re-checked under the cart_id lock by the workflow.
  const cart = await requirePurchasableCart(
    req.scope,
    req.params.company_id,
    req.params.cart_id,
    actor(req),
  );
  await attachCompanyCartCustomerWorkflow(req.scope).run({
    input: {
      cart_id: cart.id,
      company_id: req.params.company_id,
      customer_id: actor(req)!,
    },
  });
  return res.json({ cart: await getCart(req.scope, cart.id) });
}
export async function createPaymentCollection(
  req: MedusaRequest,
  res: MedusaResponse,
) {
  const input = body(
    req.params.cart_id
      ? StoreCreatePaymentCollection.partial()
      : StoreCreatePaymentCollection,
    req,
  );
  if (
    req.params.cart_id &&
    input.cart_id &&
    input.cart_id !== req.params.cart_id
  )
    fail("Cart ID does not match the company cart path");
  const cartId = req.params.cart_id ?? input.cart_id!;
  let cart = await requirePurchasableCart(
    req.scope,
    req.params.company_id,
    cartId,
    actor(req),
  );
  if (!cart.payment_collection) {
    // Re-checked under the cart_id lock; an existing collection is returned, not recreated.
    await createCompanyPaymentCollectionWorkflow(req.scope).run({
      input: {
        company_id: req.params.company_id,
        cart_id: cart.id,
        customer_id: actor(req)!,
      },
    });
    cart = await getCart(req.scope, cart.id);
  }
  return res.json({ payment_collection: cart.payment_collection, cart });
}
export async function calculateShippingOption(
  req: MedusaRequest,
  res: MedusaResponse,
) {
  const input = body(
    req.params.cart_id
      ? StoreCalculateShippingOptionPrice.partial({ cart_id: true }).strict()
      : StoreCalculateShippingOptionPrice.strict(),
    req,
  );
  if (
    req.params.cart_id &&
    input.cart_id &&
    input.cart_id !== req.params.cart_id
  )
    fail("Cart ID does not match the company cart path");
  const cart = await requireCart(
    req.scope,
    req.params.company_id,
    req.params.cart_id ?? input.cart_id!,
    actor(req),
  );
  // Native calculated-price workflow takes arbitrary IDs. Validate the option against native cart geography/profile/channel rules first.
  const { result: available } = await listShippingOptionsForCartWorkflow(
    req.scope,
  ).run({ input: { cart_id: cart.id } });
  const optionId = req.params.option_id;
  if (!(available as any[]).some((option) => option.id === optionId))
    fail("Shipping option not available for this company cart");
  const { result } = await calculateShippingOptionsPricesWorkflow(
    req.scope,
  ).run({
    input: {
      cart_id: cart.id,
      shipping_options: [{ id: optionId, data: input.data }],
    },
  });
  const { data } = await req.scope
    .resolve(ContainerRegistrationKeys.QUERY)
    .graph({
      entity: "shipping_option",
      fields: defaultStoreShippingOptionsFields,
      filters: { id: optionId },
    });
  const calculated = result[0];
  return res.json({
    shipping_option: {
      ...data[0],
      calculated_price: calculated,
      amount: calculated.calculated_amount,
      is_tax_inclusive: calculated.is_calculated_price_tax_inclusive,
    },
  });
}

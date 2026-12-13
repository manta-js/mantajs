import { MathBN, MedusaError, ContainerRegistrationKeys } from "@medusajs/framework/utils";
import { requireCart, cartFields } from "@mantajs/core/lib/context";
import { approvalService, resolveApprovalActor, type ApprovalPlacementResolver } from "../extensions";
import { amount } from "./flow";

const moneyFields = new Set(["unit_price", "compare_at_unit_price", "amount", "total", "subtotal", "tax_total", "discount_total", "original_total", "original_tax_total"]);
const exactMoney = (value: unknown) => MathBN.convert(value as never).toFixed();
const pick = (record: Record<string, unknown> | null | undefined, fields: string[]) =>
  record == null ? null : Object.fromEntries(fields.filter(key => record[key] !== undefined).map(key => [key, moneyFields.has(key) && record[key] != null ? exactMoney(record[`raw_${key}`] ?? record[key]) : record[key]]));
const taxes = (rows: Record<string, unknown>[] = []) => rows.map(row => pick(row, ["code", "description", "rate", "tax_rate_id", "provider_id"]));
const adjustments = (rows: Record<string, unknown>[] = []) => rows.map(row => pick(row, ["code", "amount", "promotion_id", "description", "provider_id"]));
const addressFields = ["first_name", "last_name", "company", "address_1", "address_2", "city", "country_code", "province", "postal_code", "phone"];

/** Resolve the same Company cart for request submission and native checkout.
 * Financing is excluded: autonomy covers discounted, taxed, shipped purchase value.
 */
export const nativeApprovalPlacementResolver: ApprovalPlacementResolver = async (input, context) => {
  if (!input.cart_id || !input.company_id || input.actor.type !== "customer" || !input.actor.id || input.operation !== "cart.complete") {
    throw new MedusaError(MedusaError.Types.NOT_ALLOWED, "Authenticated Company cart required");
  }
  const actor = await resolveApprovalActor(context.container, input.company_id, input.actor.id);
  const scopedCart = await requireCart(context.container, actor.company_id, input.cart_id, actor.customer_id);
  // Native BigNumber JSON can round or epsilon-zero the numeric projection.
  // Explicit raw fields preserve the exact server totals and item conditions.
  const { data } = await context.container.resolve(ContainerRegistrationKeys.QUERY).graph({
    entity: "cart", filters: { id: input.cart_id }, fields: [
      ...cartFields,
      "id", "raw_total", "raw_credit_line_total", "raw_subtotal", "raw_discount_total", "raw_tax_total", "raw_shipping_total",
      "items.raw_unit_price", "items.raw_compare_at_unit_price", "items.raw_total", "items.raw_subtotal", "items.raw_tax_total", "items.raw_discount_total", "items.raw_original_total", "items.raw_original_tax_total",
      "items.adjustments.*", "items.tax_lines.*", "shipping_methods.raw_amount", "shipping_methods.raw_total", "shipping_methods.raw_subtotal", "shipping_methods.raw_tax_total", "shipping_methods.raw_discount_total", "shipping_methods.adjustments.*", "shipping_methods.tax_lines.*",
    ],
  }, { throwIfKeyNotFound: true });
  if (!data[0]) throw new MedusaError(MedusaError.Types.NOT_ALLOWED, "Native cart unavailable");
  const cart = { ...scopedCart, ...data[0] };
  if (cart.metadata?.b2b_context?.company_id && cart.metadata.b2b_context.company_id !== actor.company_id) {
    throw new MedusaError(MedusaError.Types.FORBIDDEN, "Cart Company attribution changed");
  }


  if (!cart || cart.id !== input.cart_id || cart.completed_at || !/^[a-z]{3}$/.test(cart.currency_code)) {
    throw new MedusaError(MedusaError.Types.NOT_ALLOWED, "Active native cart required");
  }
  if (input.currency_code && input.currency_code !== cart.currency_code) {
    throw new MedusaError(MedusaError.Types.NOT_ALLOWED, "Cart currency changed");
  }
  if (cart.total == null || cart.credit_line_total == null) {
    throw new MedusaError(MedusaError.Types.NOT_ALLOWED, "Native cart totals required");
  }
  const purchaseTotal = MathBN.add(cart.raw_total ?? cart.total, cart.raw_credit_line_total ?? cart.credit_line_total).toFixed();
  amount(purchaseTotal); // Same exact nonnegative precision contract as the ledger.
  // Capture commercial conditions, not payment sessions, funding or volatile timestamps.
  // Cloning detaches the immutable submission from mutable graph/service objects.
  const snapshot = JSON.parse(JSON.stringify({
    schema_version: 1,
    ...actor,
    cart_id: cart.id,
    cart_customer_id: cart.customer_id,
    currency_code: cart.currency_code,
    region_id: cart.region_id,
    sales_channel_id: cart.sales_channel_id,
    total: purchaseTotal,
    subtotal: cart.raw_subtotal != null || cart.subtotal != null ? exactMoney(cart.raw_subtotal ?? cart.subtotal) : undefined,
    discount_total: cart.raw_discount_total != null || cart.discount_total != null ? exactMoney(cart.raw_discount_total ?? cart.discount_total) : undefined,
    tax_total: cart.raw_tax_total != null || cart.tax_total != null ? exactMoney(cart.raw_tax_total ?? cart.tax_total) : undefined,
    shipping_total: cart.raw_shipping_total != null || cart.shipping_total != null ? exactMoney(cart.raw_shipping_total ?? cart.shipping_total) : undefined,
    items: (cart.items ?? []).map((item: Record<string, any>) => ({
      ...pick(item, ["id", "variant_id", "product_id", "title", "variant_title", "variant_sku", "quantity", "unit_price", "compare_at_unit_price", "is_tax_inclusive", "requires_shipping", "is_discountable", "total", "subtotal", "tax_total", "discount_total", "original_total", "original_tax_total"]),
      tax_lines: taxes(item.tax_lines), adjustments: adjustments(item.adjustments),
    })),
    shipping_methods: (cart.shipping_methods ?? []).map((method: Record<string, any>) => ({
      ...pick(method, ["id", "name", "shipping_option_id", "amount", "is_tax_inclusive", "total", "subtotal", "tax_total", "discount_total", "data"]),
      tax_lines: taxes(method.tax_lines), adjustments: adjustments(method.adjustments),
    })),
    shipping_address: pick(cart.shipping_address, addressFields),
    billing_address: pick(cart.billing_address, addressFields),
    promotions: (cart.promotions ?? []).map((promotion: Record<string, unknown>) => pick(promotion, ["id", "code", "type", "is_automatic"])),
  })) as Record<string, unknown>;
  const [approved] = await approvalService(context.container).listApprovals({
    company_id: actor.company_id, buyer_id: actor.buyer_id, cart_id: cart.id,
    status: "approved", consumed_order_id: null,
  }, { take: 1 });
  return {
    cart_id: cart.id, currency_code: cart.currency_code, amount: purchaseTotal,
    snapshot, ...(approved ? { approval_id: approved.id } : {}),
  };
};

/** An application override applies to both Store submission and checkout. */
export const resolveApprovalPlacement: ApprovalPlacementResolver = (input, context) => {
  const resolver = context.container.hasRegistration("approvalPlacementResolver")
    ? context.container.resolve<ApprovalPlacementResolver>("approvalPlacementResolver")
    : nativeApprovalPlacementResolver;
  return resolver(input, context);
};

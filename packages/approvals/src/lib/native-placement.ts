import { MathBN, MedusaError } from "@medusajs/framework/utils";
import { requireCart } from "@mantajs/core/lib/context";
import { approvalService, resolveApprovalActor, type ApprovalPlacementResolver } from "../extensions";
import { amount } from "./flow";

const pick = (record: Record<string, unknown> | null | undefined, fields: string[]) =>
  record == null ? null : Object.fromEntries(fields.filter(key => record[key] !== undefined).map(key => [key, record[key]]));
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
  const cart = await requireCart(context.container, actor.company_id, input.cart_id, actor.customer_id);
  if (!cart || cart.id !== input.cart_id || cart.completed_at || !/^[a-z]{3}$/.test(cart.currency_code)) {
    throw new MedusaError(MedusaError.Types.NOT_ALLOWED, "Active native cart required");
  }
  if (input.currency_code && input.currency_code !== cart.currency_code) {
    throw new MedusaError(MedusaError.Types.NOT_ALLOWED, "Cart currency changed");
  }
  if (cart.total == null || cart.credit_line_total == null) {
    throw new MedusaError(MedusaError.Types.NOT_ALLOWED, "Native cart totals required");
  }
  const purchaseTotal = MathBN.add(cart.total, cart.credit_line_total).toString();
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
    subtotal: cart.subtotal,
    discount_total: cart.discount_total,
    tax_total: cart.tax_total,
    shipping_total: cart.shipping_total,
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

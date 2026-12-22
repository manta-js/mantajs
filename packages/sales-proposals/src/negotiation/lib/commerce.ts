import { MedusaError, Modules } from "@medusajs/framework/utils";
import {
  refreshConfirmedDraftOrderShippingMethodsWorkflow,
  createOrderWorkflow,
  deleteDraftOrdersWorkflow,
  updateDraftOrderWorkflow,
  beginDraftOrderEditWorkflow,
  addDraftOrderItemsWorkflow,
  updateDraftOrderItemWorkflow,
  addDraftOrderPromotionWorkflow,
  removeDraftOrderPromotionsWorkflow,
  addDraftOrderShippingMethodsWorkflow,
  removeDraftOrderShippingMethodWorkflow,
  confirmDraftOrderEditWorkflow,
  cancelDraftOrderEditWorkflow,
  updateOrderTaxLinesWorkflow,
  createOrUpdateOrderPaymentCollectionWorkflow,
} from "@medusajs/medusa/core-flows";
import type { MedusaContainer } from "@medusajs/framework/types";
import { companyAddress, b2b, order, query } from "./context";
import { companyAddresses } from "@mantajs/core/lib/context";
import { refreshShippingPromotions } from "./shipping-promotions";
export function resolveShippingEdit(current: any, input: any) {
  if (
    input.custom_shipping_amount === undefined ||
    input.shipping_option_id !== undefined
  )
    return input;
  const methods = current.shipping_methods ?? [];
  if (methods.length !== 1 || !methods[0].shipping_option_id)
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      "Select one shipping option before negotiating its price",
    );
  return { ...input, shipping_option_id: methods[0].shipping_option_id };
}
export async function validateCommercial(
  scope: MedusaContainer,
  companyId: string,
  input: any,
) {
  if (input.custom_shipping_amount !== undefined && !input.shipping_option_id)
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      "Select a shipping option before negotiating its price",
    );
  const selectedOption = input.shipping_option_id
    ? await scope
        .resolve(Modules.FULFILLMENT)
        .retrieveShippingOption(input.shipping_option_id)
    : null;
  const company = await b2b(scope).retrieveCompany(companyId);
  if (company.status !== "active")
    throw new MedusaError(MedusaError.Types.FORBIDDEN, "Company is suspended");
  const region = await scope
    .resolve(Modules.REGION)
    .retrieveRegion(input.region_id);
  if (region.currency_code !== company.currency_code)
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      "Region and company currency must match",
    );
  const shipping_address = input.shipping_address_id === null ? null : await companyAddress(
    scope,
    companyId,
    "shipping",
    input.shipping_address_id,
  );
  const billing_address = await companyAddress(
    scope,
    companyId,
    "billing",
    input.billing_address_id,
  );
  const { data: salesChannels } = await query(scope).graph({
    entity: "sales_channel",
    fields: ["id"],
    filters: { id: input.sales_channel_id },
  });
  if (!salesChannels[0])
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      "Unknown sales channel",
    );
  if (input.items) {
    if (
      new Set(input.items.map((i: any) => i.variant_id)).size !==
      input.items.length
    )
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        "Each variant must appear once",
      );
    const { data } = await query(scope).graph({
      entity: "product_variant",
      fields: [
        "id",
        "product.status",
        "product.sales_channels.id",
        "product.shipping_profile.id",
      ],
      filters: { id: input.items.map((i: any) => i.variant_id) },
    });
    if (
      data.length !== input.items.length ||
      data.some(
        (v: any) =>
          v.product?.status !== "published" ||
          !v.product?.sales_channels?.some(
            (s: any) => s.id === input.sales_channel_id,
          ),
      )
    )
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        "An item is not available in the selected sales channel",
      );
    const profiles = new Set(
      data.map((v: any) => v.product?.shipping_profile?.id).filter(Boolean),
    );
    if (profiles.size > 1)
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        "This quote editor supports one shipping profile per quote; split the items into separate quotes",
      );
    if (
      selectedOption &&
      profiles.size === 1 &&
      !profiles.has(selectedOption.shipping_profile_id)
    )
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        "The shipping option does not cover this quote's product shipping profile",
      );
  }
  return { company, region, shipping_address, billing_address };
}
/** Validate a native Medusa draft as it exists, without the legacy editor's
 * one-line-per-variant or one-shipping-profile restrictions. Addresses are already
 * native snapshots; their IDs are never interpreted as Company address IDs. */
export async function validateNativeDraftOffer(
  scope: MedusaContainer,
  companyId: string,
  native: any,
  { requireDelivery = true }: { requireDelivery?: boolean } = {},
) {
  const invalid = (message: string): never => {
    throw new MedusaError(MedusaError.Types.INVALID_DATA, message);
  };
  const company = await b2b(scope).retrieveCompany(companyId);
  if (company.status !== "active")
    throw new MedusaError(MedusaError.Types.FORBIDDEN, "Company is suspended");
  if (!native.region_id || !native.sales_channel_id)
    invalid("Select a region and sales channel for the native draft");
  const region = await scope
    .resolve(Modules.REGION)
    .retrieveRegion(native.region_id);
  if (
    region.currency_code !== company.currency_code ||
    native.currency_code !== company.currency_code
  )
    invalid("Native draft, region and company currency must match");
  const { data: channels } = await query(scope).graph({
    entity: "sales_channel",
    fields: ["id", "is_disabled"],
    filters: { id: native.sales_channel_id },
  });
  if (!channels[0] || channels[0].is_disabled)
    invalid("Unknown or disabled sales channel");
  // Core allows the Company billing address as the shipping fallback. Do not
  // require the legacy editor's separate shipping-address record or overwrite snapshots.
  const addresses = await companyAddresses(scope, companyId);
  if (!Array.isArray(native.items) || !native.items.length)
    invalid("Add at least one native draft item");
  for (const item of native.items) {
    const quantity = Number(item.quantity),
      price = Number(item.unit_price);
    if (!Number.isFinite(quantity) || quantity <= 0)
      invalid("Each native item quantity must be finite and positive");
    if (item.unit_price == null || !Number.isFinite(price) || price < 0)
      invalid("Each native item price must be finite and nonnegative");
  }
  const variantIds = [
    ...new Set<string>(
      native.items.map((item: any) => item.variant_id).filter(Boolean),
    ),
  ];
  const variants: any[] = variantIds.length
    ? (
        await query(scope).graph({
          entity: "product_variant",
          fields: [
            "id",
            "product.status",
            "product.sales_channels.id",
            "product.shipping_profile.id",
          ],
          filters: { id: variantIds },
        })
      ).data
    : [];
  const byId = new Map(variants.map((variant: any) => [variant.id, variant]));
  if (
    variantIds.some((id) => {
      const product = byId.get(id)?.product;
      return (
        product?.status !== "published" ||
        !product.sales_channels?.some(
          (channel: any) => channel.id === native.sales_channel_id,
        )
      );
    })
  )
    invalid("A catalogue item is not available in the selected sales channel");
  const methods = native.shipping_methods ?? [];
  const covered = new Set<string>();
  let manualDelivery = false;
  for (const method of methods) {
    if (!method.shipping_option_id) {
      manualDelivery = true;
      continue;
    }
    const option = await scope
      .resolve(Modules.FULFILLMENT)
      .retrieveShippingOption(method.shipping_option_id);
    if (option.shipping_profile_id) covered.add(option.shipping_profile_id);
  }
  const physical = native.items.filter(
    (item: any) => item.requires_shipping !== false,
  );
  if (requireDelivery && physical.length && !methods.length)
    invalid("Select delivery for the native draft");
  if (
    (requireDelivery || methods.length > 0) && !manualDelivery &&
    physical.some((item: any) => {
      if (!item.variant_id) return false; // Native custom lines have no catalogue shipping profile.
      const profile = byId.get(item.variant_id)?.product?.shipping_profile?.id;
      return !profile || !covered.has(profile);
    })
  )
    invalid(
      "Native delivery options do not cover every product shipping profile",
    );
  return { company, region, ...addresses };
}

export async function createDraft(
  scope: MedusaContainer,
  companyId: string,
  input: any,
  userId: string,
  // Cart transfers pass a server-derived ID and keep the draft on failure: the saga
  // records the draft as needs_recovery instead of deleting a row it may not own.
  // `addresses` is internal only: the full fields frozen in a transfer snapshot, after
  // the saga matched them to the Company addresses whose IDs are validated here.
  opts: {
    id?: string;
    transferId?: string;
    cleanup?: boolean;
    addresses?: {
      shipping: Record<string, any>;
      billing: Record<string, any>;
    };
  } = {},
) {
  const prepared = await validateCommercial(scope, companyId, input);
  const { result } = await createOrderWorkflow(scope).run({
    input: {
      ...(opts.id ? { id: opts.id } : {}),
      is_draft_order: true,
      status: "draft",
      region_id: input.region_id,
      sales_channel_id: input.sales_channel_id,
      customer_id: input.customer_id,
      email: input.email ?? "",
      currency_code: prepared.company.currency_code,
      ...(prepared.shipping_address ? { shipping_address: {
        ...(opts.addresses?.shipping ?? prepared.shipping_address),
        ...(input.shipping_phone ? { phone: input.shipping_phone } : {}),
      } } : {}),
      billing_address: opts.addresses?.billing ?? prepared.billing_address,
      items: input.items,
      promo_codes: [],
      metadata: {
        b2b_context: { company_id: companyId, customer_id: input.customer_id },
        b2b_proposition: true,
        ...(opts.transferId ? { b2b_transfer_id: opts.transferId } : {}),
      },
      additional_data: {
        b2b: {
          company_id: companyId,
          customer_id: input.customer_id,
          sales_channel_id: input.sales_channel_id,
          origin: input.origin || "admin",
          actor_type: input.origin === "store" ? "customer" : "user",
          actor_id: userId,
        },
      },
    } as any,
  });
  try {
    if (input.shipping_option_id || input.promo_codes?.length) {
      await beginDraftOrderEditWorkflow(scope).run({
        input: { order_id: result.id },
      });
      if (input.shipping_option_id)
        await addDraftOrderShippingMethodsWorkflow(scope).run({
          input: {
            order_id: result.id,
            shipping_option_id: input.shipping_option_id,
            custom_amount: input.custom_shipping_amount,
          },
        });
      if (input.promo_codes?.length)
        await addDraftOrderPromotionWorkflow(scope).run({
          input: { order_id: result.id, promo_codes: input.promo_codes },
        });
      await confirmDraftOrderEditWorkflow(scope).run({
        input: {
          order_id: result.id,
          // Native OrderChange.confirmed_by resolves a User, never a Customer.
          // Store provenance stays in the OrderContext and quotation history.
          ...(input.origin === "store" ? {} : { confirmed_by: userId }),
          // Native workflow typing requires a User; its persisted field is nullable.
        } as any,
      });
    }
    await refreshShippingPromotions(scope, result.id);
    await updateOrderTaxLinesWorkflow(scope).run({
      input: { order_id: result.id },
    });
    return await order(scope, result.id);
  } catch (error) {
    if (opts.cleanup === false) throw error;
    await deleteDraftOrdersWorkflow(scope)
      .run({ input: { order_ids: [result.id] } })
      .catch(() => undefined);
    throw error;
  }
}
export async function editDraft(
  scope: MedusaContainer,
  current: any,
  input: any,
  userId: string,
  companyId: string,
) {
  input = resolveShippingEdit(current, input);
  if (current.metadata?.b2b_shipping_pin) {
    const { b2b_shipping_pin, ...metadata } = current.metadata;
    await scope.resolve(Modules.ORDER).updateOrders([
      {
        id: current.id,
        metadata: { ...metadata, b2b_shipping_pin: null },
      },
    ]);
  }
  const prepared = await validateCommercial(scope, companyId, {
    ...input,
    region_id: current.region_id,
    sales_channel_id: current.sales_channel_id,
    items:
      input.items ??
      current.items.map((i: any) => ({
        variant_id: i.variant_id,
        quantity: i.quantity,
      })),
    shipping_option_id:
      input.shipping_option_id === undefined
        ? current.shipping_methods?.[0]?.shipping_option_id
        : input.shipping_option_id,
  });
  if (input.region_id && input.region_id !== current.region_id)
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      "Changing a proposal region is not supported; create another proposition",
    );
  if (
    input.sales_channel_id &&
    input.sales_channel_id !== current.sales_channel_id
  )
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      "Changing a proposal sales channel is not supported; create another proposition",
    );
  if (
    input.shipping_address_id ||
    input.billing_address_id ||
    input.email !== undefined ||
    input.shipping_phone !== undefined
  )
    await updateDraftOrderWorkflow(scope).run({
      input: {
        id: current.id,
        user_id: userId,
        ...(input.email !== undefined ? { email: input.email } : {}),
        ...(input.shipping_address_id || input.shipping_phone !== undefined
          ? {
              shipping_address: {
                ...(input.shipping_address_id
                  ? prepared.shipping_address
                  : current.shipping_address),
                ...(input.shipping_phone !== undefined
                  ? { phone: input.shipping_phone }
                  : {}),
              },
            }
          : {}),
        ...(input.billing_address_id
          ? { billing_address: prepared.billing_address }
          : {}),
      },
    });
  await beginDraftOrderEditWorkflow(scope).run({
    input: { order_id: current.id },
  });
  try {
    if (input.items) {
      const previous = new Map<string, any>(
        current.items.map((i: any) => [i.variant_id, i]),
      );
      const updates: any[] = [];
      const added: any[] = [];
      for (const item of input.items) {
        const old = previous.get(item.variant_id);
        if (old) {
          updates.push({
            id: old.id,
            quantity: item.quantity,
            unit_price: item.unit_price ?? old.unit_price,
          });
          previous.delete(item.variant_id);
        } else added.push(item);
      }
      for (const old of previous.values())
        updates.push({ id: old.id, quantity: 0 });
      if (updates.length)
        await updateDraftOrderItemWorkflow(scope).run({
          input: { order_id: current.id, items: updates },
        });
      if (added.length)
        await addDraftOrderItemsWorkflow(scope).run({
          input: { order_id: current.id, items: added },
        });
    }
    if (input.promo_codes !== undefined) {
      const codes = (current.promotions ?? []).map((p: any) => p.code);
      const removed = codes.filter(
        (c: string) => !input.promo_codes.includes(c),
      );
      const added = input.promo_codes.filter((c: string) => !codes.includes(c));
      if (removed.length)
        await removeDraftOrderPromotionsWorkflow(scope).run({
          input: { order_id: current.id, promo_codes: removed },
        });
      if (added.length)
        await addDraftOrderPromotionWorkflow(scope).run({
          input: { order_id: current.id, promo_codes: added },
        });
    }
    if (
      input.shipping_option_id !== undefined ||
      input.custom_shipping_amount !== undefined
    ) {
      for (const method of current.shipping_methods ?? [])
        await removeDraftOrderShippingMethodWorkflow(scope).run({
          input: { order_id: current.id, shipping_method_id: method.id },
        });
      if (input.shipping_option_id)
        await addDraftOrderShippingMethodsWorkflow(scope).run({
          input: {
            order_id: current.id,
            shipping_option_id: input.shipping_option_id,
            custom_amount: input.custom_shipping_amount,
          },
        });
    }
    await confirmDraftOrderEditWorkflow(scope).run({
      input: { order_id: current.id, confirmed_by: userId },
    });
  } catch (error) {
    await cancelDraftOrderEditWorkflow(scope)
      .run({ input: { order_id: current.id } })
      .catch(() => undefined);
    throw error;
  }
  await refreshShippingPromotions(scope, current.id);
  await updateOrderTaxLinesWorkflow(scope).run({
    input: { order_id: current.id },
  });
  const updated = await order(scope, current.id);
  await createOrUpdateOrderPaymentCollectionWorkflow(scope).run({
    input: { order_id: current.id, amount: updated.total },
  });
  return updated;
}

export async function pinShipping(scope: MedusaContainer, orderId: string) {
  if (!scope.hasRegistration("weight_shipping")) return;
  const current = await order(scope, orderId);
  const method = current.shipping_methods[0];
  if (!method || method.is_custom_amount) return;
  const option = await scope
    .resolve(Modules.FULFILLMENT)
    .retrieveShippingOption(method.shipping_option_id);
  const cardId = (option.data as any)?.rate_card_id;
  if (!cardId) return;
  const card = await scope
    .resolve<any>("weight_shipping")
    .retrieveWeightRateCard(cardId);
  await scope.resolve(Modules.ORDER).updateOrders([
    {
      id: orderId,
      metadata: {
        ...current.metadata,
        b2b_shipping_pin: {
          rate_card_id: cardId,
          version_id:
            (option.data as any)?.version_id || card.active_version_id,
        },
      },
    },
  ]);
  await refreshConfirmedDraftOrderShippingMethodsWorkflow(scope).run({
    input: { order_id: orderId },
  });
  await refreshShippingPromotions(scope, orderId);
}

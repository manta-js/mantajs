import { assertCheckoutContact } from "@mantajs/core/lib/checkout-contact";
import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import {
  MathBN,
  MedusaError,
  Modules,
  QueryContext,
} from "@medusajs/framework/utils";
import { z } from "@medusajs/framework/zod";
import {
  listShippingOptionsForOrderWorkflow,
  fetchShippingOptionForOrderWorkflow,
  updateDraftOrderWorkflow,
  beginDraftOrderEditWorkflow,
  removeDraftOrderShippingMethodWorkflow,
  addDraftOrderShippingMethodsWorkflow,
  confirmDraftOrderEditWorkflow,
  cancelDraftOrderEditWorkflow,
  updateOrderTaxLinesWorkflow,
} from "@medusajs/medusa/core-flows";
import { b2b, getProposition, query, service } from "./context";
import { nativeNegotiatedDraft, negotiationBuyer } from "./draft-purchase";
import { withPropositionLease } from "./lease";
import { assertRevision, publicSnapshot } from "./policy";
import { assertQuoteOpen } from "./quote-policy";
import { assertCommercialDraftMutable } from "./commercial-draft-guard";
import { assertNoPendingNativeEdit } from "./pending-edit";
import { validateNativeDraftOffer } from "./commerce";
import { refreshShippingPromotions } from "./shipping-promotions";
import { draftSnapshotHash, negotiatedDraftSnapshot } from "./draft-snapshot";
import {
  checkoutDeliveryKey,
  deliveryDeferred,
  assertDeferredMerchandise,
  currentCheckoutDelivery,
} from "./deferred-delivery";
const key = z.string().min(1).max(120);
const selection = z
  .object({
    revision: z.number().int().min(1),
    draft_version: z.number().int().min(1),
    shipping_address_id: key.optional(),
    shipping_phone: z.string().trim().min(1).max(100).optional(),
    shipping_option_id: key.optional(),
    shipping_option_ids: z
      .array(key)
      .min(1)
      .max(20)
      .refine(
        (ids) => new Set(ids).size === ids.length,
        "Duplicate shipping options",
      )
      .optional(),
  })
  .strict()
  .refine(
    (input) => !input.shipping_phone || input.shipping_address_id,
    "A phone requires an address selection",
  )
  .refine(
    (input) =>
      input.shipping_address_id ||
      input.shipping_option_id ||
      input.shipping_option_ids,
    "Select a company address or delivery option",
  )
  .refine(
    (input) => !(input.shipping_option_id && input.shipping_option_ids),
    "Select singular or multiple delivery options",
  );
const addressFields = [
  "id",
  "kind",
  "company",
  "first_name",
  "last_name",
  "address_1",
  "address_2",
  "city",
  "province",
  "postal_code",
  "country_code",
  "phone",
];
const pick = (row: any, fields: string[]) =>
  Object.fromEntries(
    fields
      .filter((field) => row[field] != null)
      .map((field) => [field, row[field]]),
  );
function conflict(message: string): never {
  throw new MedusaError(MedusaError.Types.CONFLICT, message);
}
async function read(req: MedusaRequest) {
  const actor = (req as any).auth_context;
  if (actor?.actor_type !== "customer" || !actor.actor_id)
    throw new MedusaError(
      MedusaError.Types.UNAUTHORIZED,
      "Buyer authentication required",
    );
  const p = await getProposition(
    req.scope,
    req.params.company_id,
    req.params.proposition_id,
    actor.actor_id,
    true,
  );
  await negotiationBuyer(req.scope, p.company_id, actor.actor_id);
  if (!deliveryDeferred(p) || p.status !== "published")
    throw new MedusaError(
      MedusaError.Types.NOT_FOUND,
      "Checkout delivery is unavailable",
    );
  assertQuoteOpen(p);
  const native = await nativeNegotiatedDraft(req.scope, p.draft_order_id);
  const [binding] = await b2b(req.scope).listOrderContexts(
    { order_id: native.id, company_id: p.company_id },
    { take: 1 },
  );
  if (
    !binding ||
    binding.order_id !== native.id ||
    binding.company_id !== p.company_id ||
    native.is_draft_order !== true
  )
    conflict("The actual Company draft is required");
  const company = await b2b(req.scope).retrieveCompany(p.company_id);
  if (
    company.status !== "active" ||
    company.currency_code !== native.currency_code ||
    (native.metadata?.b2b_context?.company_id &&
      native.metadata.b2b_context.company_id !== p.company_id)
  )
    conflict("Company currency or native attribution changed");
  assertDeferredMerchandise(p, native);
  return { p, native, customerId: actor.actor_id as string };
}
// Use the same pricing workflow as a native draft order. An unavailable
// carrier quote must never be shown as free delivery.
async function deliveryPrice(req: MedusaRequest, order: any, id: string) {
  try {
    const { result } = await fetchShippingOptionForOrderWorkflow(req.scope).run({
      input: {
        order_id: order.id,
        shipping_option_id: id,
        currency_code: order.currency_code,
      },
    });
    const raw = result?.calculated_price?.calculated_amount;
    if (raw == null || String(raw).trim() === "") return null;
    const value = Number(raw);
    return Number.isFinite(value) && value >= 0 ? value : null;
  } catch {
    return null;
  }
}
async function options(req: MedusaRequest, native: any) {
  if (!native.shipping_address?.country_code) return [];
  const { result } = await listShippingOptionsForOrderWorkflow(req.scope).run({
    input: { order_id: native.id },
  });
  if (!result.length) return [];
  // Use the same native storefront rule resolver as Company cart shipping.
  const { data: enabled } = await query(req.scope).graph({
    entity: "shipping_options",
    fields: ["id"],
    filters: { id: result.map((option: any) => option.id) },
    context: QueryContext({ is_return: "false", enabled_in_store: "true" }),
  });
  const ids = new Set(enabled.map((option: any) => option.id));
  return result.filter(
    (option: any) =>
      ids.has(option.id) &&
      option.provider?.is_enabled !== false &&
      !option.insufficient_inventory,
  );
}
async function view(req: MedusaRequest, p: any, native: any) {
  const addresses = await b2b(req.scope).listCompanyAddresses({
    company_id: p.company_id,
    kind: "shipping",
  });
  const available = await options(req, native);
  const profileIds = [
    ...new Set(
      available
        .map((option: any) => option.shipping_profile_id)
        .filter(Boolean),
    ),
  ];
  const profiles = profileIds.length
    ? await req.scope
        .resolve<any>(Modules.FULFILLMENT)
        .listShippingProfiles({ id: profileIds }, { select: ["id", "name"] })
    : [];
  const envelope = currentCheckoutDelivery(p, native);
  const ready = Boolean(
    envelope?.ready &&
    envelope.snapshot_hash ===
      draftSnapshotHash(
        negotiatedDraftSnapshot(native, p.company_id, p.id, p.revision),
      ),
  );
  const publishedTotal =
    p.published_snapshot?.shipping_address?.country_code &&
    p.published_snapshot.shipping_methods?.length
      ? p.published_snapshot.total
      : null;
  return {
    published_total: publishedTotal,
    checkout_total: ready ? native.total : null,
    total_delta:
      ready && publishedTotal != null
        ? MathBN.sub(native.total, publishedTotal).toFixed()
        : null,
    revision: p.revision,
    draft_version: native.version,
    shipping_addresses: addresses.map((address: any) =>
      pick(address, addressFields),
    ),
    shipping_options: await Promise.all(available.map(async (option: any) => ({
      amount: await deliveryPrice(req, native, option.id),
      ...pick(option, ["id", "name", "price_type", "shipping_profile_id"]),
      shipping_profile_name:
        profiles.find(
          (profile: any) => profile.id === option.shipping_profile_id,
        )?.name ?? null,
    }))),
    order: publicSnapshot(native),
    quote_total: native.total,
    currency_code: native.currency_code,
    ready,
    selected_shipping_address_id: envelope?.shipping_address_id ?? null,
    selected_shipping_option_id:
      native.shipping_methods?.[0]?.shipping_option_id ?? null,
    selected_shipping_option_ids: (native.shipping_methods ?? [])
      .map((method: any) => method.shipping_option_id)
      .filter(Boolean),
  };
}
export async function getCheckoutDelivery(
  req: MedusaRequest,
  res: MedusaResponse,
) {
  const { p, native } = await read(req);
  res.setHeader("Cache-Control", "private, no-store");
  return res.json(await view(req, p, native));
}
export async function selectCheckoutDelivery(
  req: MedusaRequest,
  res: MedusaResponse,
) {
  const parsed = selection.safeParse(req.body);
  if (!parsed.success)
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      "Provide only revision, draft_version and company delivery selections",
    );
  const input = parsed.data;
  const selectedIds =
    input.shipping_option_ids ??
    (input.shipping_option_id ? [input.shipping_option_id] : []);
  const initial = await read(req);
  return withPropositionLease(
    req.scope,
    `draft:${initial.p.draft_order_id}`,
    () =>
      withPropositionLease(req.scope, initial.p.id, async () => {
        const { p, native, customerId } = await read(req);
        assertRevision(p, input.revision);
        if (native.version !== input.draft_version)
          conflict("This draft changed; reload checkout delivery");
        const accepted = await service(req.scope).listPropositionAcceptances(
          {
            proposition_id: p.id,
            company_id: p.company_id,
            revision: p.revision,
          },
          { take: 1 },
        );
        if (accepted.length)
          conflict("Delivery is immutable after commercial acceptance");
        await assertCommercialDraftMutable(req.scope, p);
        await assertNoPendingNativeEdit(req.scope, p);
        const previous = currentCheckoutDelivery(p, native);
        if (previous && previous.customer_id !== customerId)
          conflict(
            "Another Company Buyer owns this checkout delivery selection",
          );
        let address: any;
        let selectedAddressId =
          input.shipping_address_id ?? previous?.shipping_address_id ?? null;
        if (!input.shipping_address_id && selectedAddressId) {
          const owned = await b2b(req.scope).listCompanyAddresses({
            id: selectedAddressId,
            company_id: p.company_id,
            kind: "shipping",
          });
          if (
            !owned.some(
              (row: any) =>
                row.id === selectedAddressId && row.company_id === p.company_id,
            )
          )
            conflict("This delivery address is no longer available");
        }
        if (input.shipping_address_id) {
          const addresses = await b2b(req.scope).listCompanyAddresses({
            id: input.shipping_address_id,
            company_id: p.company_id,
            kind: "shipping",
          });
          address = addresses.find(
            (row: any) =>
              row.id === input.shipping_address_id &&
              row.company_id === p.company_id,
          );
          if (!address || address.kind !== "shipping")
            throw new MedusaError(
              MedusaError.Types.NOT_FOUND,
              "Company delivery address not found",
            );
          const {
            id: _id,
            kind: _kind,
            ...shipping_address
          } = pick(address, addressFields);
          if (input.shipping_phone)
            shipping_address.phone = input.shipping_phone;
          await updateDraftOrderWorkflow(req.scope).run({
            input: { id: native.id, shipping_address, user_id: customerId },
          });
        }
        const current = await nativeNegotiatedDraft(req.scope, native.id);
        if (selectedIds.length) {
          const available = await options(req, current);
          if (
            selectedIds.some(
              (id) => !available.some((option: any) => option.id === id),
            )
          )
            conflict(
              "This delivery option is unavailable for the Company draft",
            );
          const profiles = selectedIds.map(
            (id) =>
              available.find((option: any) => option.id === id)
                ?.shipping_profile_id,
          );
          if (new Set(profiles).size !== profiles.length)
            conflict("Select one delivery option per shipping profile");
        }
        // Saving an address alone must not confirm an empty native order edit.
        if (selectedIds.length || current.shipping_methods?.length) {
          await beginDraftOrderEditWorkflow(req.scope).run({
            input: { order_id: native.id },
          });
          try {
            for (const method of current.shipping_methods ?? [])
              await removeDraftOrderShippingMethodWorkflow(req.scope).run({
                input: { order_id: native.id, shipping_method_id: method.id },
              });
            for (const id of selectedIds)
              await addDraftOrderShippingMethodsWorkflow(req.scope).run({
                input: { order_id: native.id, shipping_option_id: id },
              });
            await confirmDraftOrderEditWorkflow(req.scope).run({
              input: { order_id: native.id, confirmed_by: customerId },
            });
          } catch (error) {
            await cancelDraftOrderEditWorkflow(req.scope)
              .run({ input: { order_id: native.id } })
              .catch(() => undefined);
            throw error;
          }
        }
        await refreshShippingPromotions(req.scope, native.id);
        await updateOrderTaxLinesWorkflow(req.scope).run({
          input: { order_id: native.id },
        });
        const final = await nativeNegotiatedDraft(req.scope, native.id);
        assertDeferredMerchandise(p, final);
        if (selectedIds.length) {
          assertCheckoutContact(final);
          await validateNativeDraftOffer(req.scope, p.company_id, final);
        }
        const envelope = {
          proposition_id: p.id,
          revision: p.revision,
          company_id: p.company_id,
          customer_id: customerId,
          shipping_address_id: selectedAddressId,
          ready: selectedIds.length > 0,
          snapshot_hash: draftSnapshotHash(
            negotiatedDraftSnapshot(final, p.company_id, p.id, p.revision),
          ),
        };
        await req.scope
          .resolve<any>(Modules.ORDER)
          .updateOrders([
            {
              id: final.id,
              metadata: { ...final.metadata, [checkoutDeliveryKey]: envelope },
            },
          ]);
        final.metadata = { ...final.metadata, [checkoutDeliveryKey]: envelope };
        res.setHeader("Cache-Control", "private, no-store");
        return res.json(await view(req, p, final));
      }),
  );
}

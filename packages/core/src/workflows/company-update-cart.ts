import { recordCartActionStep } from "./cart-action-audit";
import {
  createStep,
  createWorkflow,
  StepResponse,
  WorkflowResponse,
  transform,
} from "@medusajs/framework/workflows-sdk";
import {
  CartWorkflowEvents,
  MedusaError,
  Modules,
} from "@medusajs/framework/utils";
import { z } from "@medusajs/framework/zod";
import {
  acquireLockStep,
  releaseLockStep,
  prepareCartToUpdateStep,
  updateCartsStep,
  emitEventStep,
} from "@medusajs/medusa/core-flows";
import type { CompanyCartInput } from "./company-cart-mutations";
import { companyCartWriteGuardStep } from "./company-cart-write-common";
import { refreshCompanyCartWorkflow } from "./company-cart-refresh";
import {
  checkoutEmail,
  checkoutShippingAddress,
} from "../lib/checkout-contact";

export type UpdateCompanyCartInput = CompanyCartInput & {
  update: {
    email?: string;
    shipping_address?: Record<string, unknown>;
    billing_address?: Record<string, unknown>;
  };
};
const updateSchema = z
  .object({
    email: checkoutEmail.optional(),
    shipping_address: checkoutShippingAddress.optional(),
    billing_address: checkoutShippingAddress.optional(),
  })
  .strict()
  .refine(
    (value) => Object.keys(value).length > 0,
    "Provide contact or address changes",
  );

const b2bPrepareCompanyContactUpdateStep = createStep(
  "b2b-prepare-company-contact-update",
  async ({ input, cart }: { input: UpdateCompanyCartInput; cart: any }) => {
    const normalized = { ...input.update };
    for (const key of ["shipping_address", "billing_address"] as const) {
      const next = normalized[key];
      if (typeof next?.country_code === "string")
        normalized[key] = {
          ...next,
          country_code: next.country_code.toLowerCase(),
        };
    }
    const result = updateSchema.safeParse(normalized);
    if (!result.success)
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        "Only transaction email and address fields can change",
      );
    const changes = result.data;
    const data: any = { id: cart.id, ...changes };
    // Reuse existing owned address IDs: the native public update step snapshots
    // and compensates their field updates rather than replacing their identity.
    for (const key of ["shipping_address", "billing_address"] as const) {
      if (changes[key]) {
        const previous = cart[key] ?? {};
        const fields = Object.fromEntries(
          Object.entries(previous).filter(([field]) =>
            [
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
            ].includes(field),
          ),
        );
        data[key] = {
          ...fields,
          ...changes[key],
          ...(previous.id ? { id: previous.id } : {}),
        };
      }
    }
    const next = data.shipping_address;
    const previous = cart.shipping_address;
    if (
      next?.country_code &&
      !cart.region?.countries?.some(
        (country: any) => country.iso_2 === next.country_code,
      )
    )
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        `Country with code ${next.country_code} is not within region ${cart.region?.name}`,
      );
    const taxChanged =
      !!next &&
      ["country_code", "province", "postal_code", "city"].some(
        (key) => next[key] !== undefined && next[key] !== previous?.[key],
      );
    return new StepResponse(
      { data, taxChanged },
      {
        id: cart.id,
        shipping_address_id: previous?.id ?? null,
        billing_address_id: cart.billing_address?.id ?? null,
      },
    );
  },
  async (snapshot, { container }) => {
    if (!snapshot) return;
    // updateCartsStep restores scalar fields and existing address data. Restore
    // the references too, including a previously absent billing/shipping address.
    await container.resolve(Modules.CART).updateCarts([snapshot]);
  },
);

const b2bUpdateCompanyCartWorkflow = createWorkflow(
  { name: "b2b-update-company-cart", idempotent: false },
  (input: UpdateCompanyCartInput) => {
    acquireLockStep({ key: input.cart_id, timeout: 2, ttl: 30 });
    const cart = companyCartWriteGuardStep(input);
    const prepared = b2bPrepareCompanyContactUpdateStep({ input, cart });
    const data = prepareCartToUpdateStep({
      input: prepared.data,
      region: cart.region,
      cartToUpdate: cart,
      customer: { customer: null, email: cart.email },
      salesChannel: null,
    });
    const written = updateCartsStep(transform(data, (data) => [data]));
    const refreshed = refreshCompanyCartWorkflow.runAsStep({
      input: transform({ input, prepared, written }, ({ input, prepared }) => ({
        company_id: input.company_id,
        customer_id: input.customer_id,
        cart_id: input.cart_id,
        force_refresh: prepared.taxChanged,
      })),
    });
    const emitted = emitEventStep({
      eventName: CartWorkflowEvents.UPDATED,
      data: transform({ cart, refreshed }, ({ cart }) => ({ id: cart.id })),
    });
    const activity = recordCartActionStep(transform({ input, emitted }, ({ input }) => ({ ...input, action: "contact_updated" as const,  })));
    releaseLockStep({
      key: transform({ activity, cart, emitted }, ({ cart }) => cart.id),
    });
    return new WorkflowResponse(undefined);
  },
);
export { b2bUpdateCompanyCartWorkflow as updateCompanyCartWorkflow };

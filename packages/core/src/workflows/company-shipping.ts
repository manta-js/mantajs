import { recordCartActionStep } from "./cart-action-audit";
import {
  createStep,
  createWorkflow,
  StepResponse,
  WorkflowResponse,
  transform,
} from "@medusajs/framework/workflows-sdk";
import { CartWorkflowEvents, MedusaError } from "@medusajs/framework/utils";
import {
  acquireLockStep,
  releaseLockStep,
  validateCartShippingOptionsPriceStep,
  validateAndReturnShippingMethodsDataStep,
  removeShippingMethodFromCartStep,
  addShippingMethodToCartStep,
  emitEventStep,
} from "@medusajs/medusa/core-flows";
import { guardCompanyCartMutation } from "../lib/cart-hold";
import {
  resolveCompanyShippingOptionsWorkflow,
  type CompanyShippingInput,
  type CompanyPricedShippingOption,
} from "./company-shipping-resolution";
import { refreshCompanyCartWorkflow } from "./company-cart-refresh";
function invalid(message: string): never {
  throw new MedusaError(MedusaError.Types.INVALID_DATA, message);
}
const b2bGuardCompanyShippingStep = createStep(
  "b2b-guard-company-shipping",
  async (input: CompanyShippingInput, { container }) => {
    if (!input.options?.length)
      invalid("At least one shipping option is required");
    return new StepResponse(await guardCompanyCartMutation(container, input));
  },
);
const b2bPrepareCompanyShippingAttachmentStep = createStep(
  "b2b-prepare-company-shipping-attachment",
  async (input: {
    input: CompanyShippingInput;
    options: CompanyPricedShippingOption[];
    cart: any;
    context: Record<string, any>;
  }) => {
    const cart = input.cart;
    const profiles = new Set(
      input.options.map((o) => o.shipping_profile_id).filter(Boolean),
    );
    if (profiles.size !== input.options.length)
      invalid("Shipping options must have distinct shipping profiles");
    return new StepResponse({
      removeIds: (cart.shipping_methods ?? [])
        .filter(
          (m: any) =>
            !m.shipping_option?.shipping_profile_id ||
            profiles.has(m.shipping_option.shipping_profile_id),
        )
        .map((m: any) => m.id),
      validation: input.input.options!.map((o) => {
        const option = input.options.find((s) => s.id === o.id)!;
        return {
          id: o.id,
          provider_id: option.provider_id,
          option_data: option.data ?? {},
          method_data: o.data ?? {},
          context: {
            ...cart,
            ...input.context,
            from_location: option.stock_location ?? {},
          },
        };
      }),
    });
  },
);

// As with the native cart workflows, runAsStep callers must already hold cart_id.
// Top-level calls acquire it here; acquisition compensation releases it on failure.
const b2bAddCompanyShippingMethodWorkflow = createWorkflow(
  "b2b-add-company-shipping-method",
  (input: CompanyShippingInput) => {
    acquireLockStep({ key: input.cart_id, timeout: 2, ttl: 120 });
    const guarded = b2bGuardCompanyShippingStep(input);
    const resolved = resolveCompanyShippingOptionsWorkflow.runAsStep({
      input: transform({ input, guarded }, ({ input }) => input),
    });
    const options = resolved.options;
    const validPrice = validateCartShippingOptionsPriceStep({
      shippingOptions: options,
    });
    const prepared = b2bPrepareCompanyShippingAttachmentStep(
      transform({ input, resolved, validPrice }, ({ input, resolved }) => ({
        input,
        ...resolved,
      })),
    );
    const validated = validateAndReturnShippingMethodsDataStep(
      prepared.validation,
    );
    const removed = removeShippingMethodFromCartStep({
      shipping_method_ids: transform(
        { prepared, validated },
        ({ prepared }) => prepared.removeIds,
      ),
    });
    const methods = addShippingMethodToCartStep({
      shipping_methods: transform(
        { input, options, validated, removed },
        ({ input, options, validated }) =>
          options.map((o) => {
            const price = o.calculated_price;
            if (
              !price ||
              price.calculated_amount === null ||
              price.calculated_amount === undefined
            )
              invalid(`Shipping option ${o.id} does not have a price`);
            return {
              cart_id: input.cart_id,
              shipping_option_id: o.id,
              name: o.name,
              amount: price.calculated_amount,
              is_tax_inclusive: !!price.is_calculated_price_tax_inclusive,
              data: validated?.find((d) => d[o.id])?.[o.id] ?? {},
            };
          }),
      ),
    });
    const refreshed = refreshCompanyCartWorkflow.runAsStep({
      input: {
        cart_id: input.cart_id,
        company_id: input.company_id,
        customer_id: input.customer_id,
        shipping_methods: methods,
        additional_data: input.additional_data,
      },
    });
    const emitted = emitEventStep({
      eventName: CartWorkflowEvents.UPDATED,
      data: transform({ input, refreshed }, ({ input }) => ({
        id: input.cart_id,
      })),
    });
    const activity = recordCartActionStep(transform({ input, emitted }, ({ input }) => ({ ...input, action: "shipping_updated" as const,  })));
    releaseLockStep({
      key: transform({ activity, input, emitted }, ({ input }) => input.cart_id),
    });
    return new WorkflowResponse(methods);
  },
);
export { b2bAddCompanyShippingMethodWorkflow as addCompanyShippingMethodWorkflow };
export {
  listCompanyShippingOptionsWorkflow,
  calculateCompanyShippingOptionWorkflow,
} from "./company-shipping-resolution";
export type {
  CompanyShippingInput,
  CompanyPricedShippingOption,
} from "./company-shipping-resolution";

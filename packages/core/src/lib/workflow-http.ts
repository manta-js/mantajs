import type {
  MedusaRequest,
  MedusaResponse,
  MedusaNextFunction,
} from "@medusajs/framework/http";
import { MedusaError } from "@medusajs/framework/utils";
import { WorkflowManager } from "@medusajs/framework/orchestration";
import { nativeWorkflowIds } from "./native-workflow-ids";

export { nativeWorkflowIds };

/**
 * Exact IDs of the suite workflows that carry B2B policy: Core, Company
 * payment options, bank transfer, propositions and consignment. They take
 * trusted Company, actor or policy input that only their dedicated routes
 * derive. Matching is exact; a custom workflow named alike is not listed.
 */
export const suitePolicyWorkflows: ReadonlySet<string> = new Set([
  "b2b-create-company-order",
  "b2b-confirm-return-receive",
  "b2b-create-campaign",
  "b2b-create-promotion",
  "b2b-export-scoped-orders",
  "b2b-create-company-draft-order",
  "b2b-link-applied-draft-promotions",
  "b2b-prepare-company-cart-draft",
  "b2b-complete-company-cart",
  "b2b-attach-cart-customer",
  "b2b-register-company-workflow",
  "b2b-delete-company-cart-items",
  "b2b-update-company-cart-line-item",
  "b2b-add-company-cart-line-items",
  "manta-company-cart-line-item-intent-v1",
  "manta-native-cart-line-item-intent-v1",
  "manta-saved-list-cart-intent-v1",
  "lists-add-personal-to-cart",
  "b2b-update-company-cart",
  "b2b-refresh-company-cart",
  "b2b-reprice-company-cart-lines",
  "b2b-update-company-cart-promotions",
  "b2b-refresh-company-cart-shipping-methods",
  "b2b-resolve-company-shipping-options",
  "b2b-list-company-shipping-options",
  "b2b-calculate-company-shipping-option",
  "b2b-add-company-shipping-method",
  "b2b-update-company-cart-taxes",
  "b2b-update-company-payment-session",
  "b2b-create-company-payment-collection",
  "b2b-create-company-cart-payment",
  "b2b-cart-transfer",
  "b2b-grant-company-buyer",
  "b2b-claim-company-invitation",
  "b2b-create-company-buyer",
  "b2b-update-commerce-settings",
  "b2b-export-scoped-customers",
  "company-bank-cart",
  "bank-complete-cart",
  "b2b-confirm-proposition",
  "consignment-logistics",
  "consignment-create-count",
  "consignment-validate-count",
  "consignment-explain-count",
  "consignment-return-logistics",
  "consignment-create-request",
  "consignment-request-action",
  "consignment-create-sales",
  "consignment-validate-sales",
  "consignment-create-return",
  "consignment-attach-store",
]);

/**
 * Reviewed native workflows the generic runner keeps: the asynchronous product
 * import and its confirmation steps. They read a CSV into catalog products and
 * touch no order, cart, customer, payment, link or reservation record.
 */
export const genericRunnerNativeWorkflows: ReadonlySet<string> = new Set([
  "import-products",
  "import-products-as-chunks",
]);

/**
 * Native workflows refused on the generic runner: every registered 2.23.1 ID
 * outside the reviewed allow-list. They take no segment policy, including the
 * link (`create-link`, `dismiss-link`…) and reservation primitives.
 */
export const nativeCommerceWorkflows: ReadonlySet<string> = new Set(
  [...nativeWorkflowIds].filter((id) => !genericRunnerNativeWorkflows.has(id)),
);

/** Suite workflows accept trusted actor/provenance input. Their dedicated HTTP
 * adapters authenticate, apply resource policies and derive the current actor.
 * A generic workflow run/continuation must not bypass that boundary. Native
 * workflows follow the same rule: their scoped Admin routes apply the
 * personal/Company segmentation. Unknown IDs are custom merchant or plugin
 * workflows: they keep the runner and their plugin owns its HTTP policy.
 * Backend `workflow(container).run()` calls never pass through this guard.
 */
export function guardCoreWorkflowMutation(
  req: MedusaRequest,
  _res: MedusaResponse,
  next: MedusaNextFunction,
) {
  // Split before decoding so encoded slashes remain part of the SDK's exact ID.
  const segment = req.originalUrl.split("?")[0].split("/")[3];
  let exactWorkflowId: string | undefined;
  try {
    exactWorkflowId = segment ? decodeURIComponent(segment) : undefined;
  } catch {
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      "Invalid URL encoding",
    );
  }
  const workflowId = exactWorkflowId?.toLowerCase();
  if (workflowId && suitePolicyWorkflows.has(workflowId))
    throw new MedusaError(
      MedusaError.Types.FORBIDDEN,
      "Use the dedicated B2B or company-scoped API for this workflow",
    );
  if (workflowId && nativeCommerceWorkflows.has(workflowId))
    throw new MedusaError(
      MedusaError.Types.FORBIDDEN,
      "Use the dedicated scoped Admin API for this native workflow",
    );
  // The framework creates scheduled jobs dynamically. Their actual registered
  // metadata, rather than a name prefix, identifies this internal entry point.
  if (
    exactWorkflowId &&
    WorkflowManager.getWorkflow(exactWorkflowId)?.options.schedule
  )
    throw new MedusaError(
      MedusaError.Types.FORBIDDEN,
      "Scheduled jobs must run through the scheduler or an authorized backend",
    );
  next();
}

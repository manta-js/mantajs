import { salesOptions } from "../negotiation/lib/options";
import { container } from "@medusajs/framework";
import { ContainerRegistrationKeys } from "@medusajs/framework/utils";
import { assertNegotiationInstallation } from "../negotiation/lib/installation";
import registerDraftPolicy from "../negotiation/register-draft-policy";

// Medusa discovers plugin workflows after module initialization, not src/loaders.
// Install the policy synchronously; duplicate or invalid registration aborts bootstrap.
const config = container.resolve(ContainerRegistrationKeys.CONFIG_MODULE);
assertNegotiationInstallation(config.plugins ?? []);
salesOptions(container);
registerDraftPolicy({ container });

// Register the shared negotiation workflows once, with Sales Proposals.
export {
  confirmProposition,
  type ConfirmPropositionInput,
} from "../negotiation/workflows/confirm";
export { generatePublishedOfferDocumentWorkflow } from "../negotiation/workflows/generate-published-offer-document";

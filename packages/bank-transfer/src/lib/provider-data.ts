import type { MedusaContainer } from "@medusajs/framework/types";
import {
  BigNumber,
  ContainerRegistrationKeys,
  MedusaError,
} from "@medusajs/framework/utils";
import { getBankSettings } from "./bank-transfer";
import { signBankContext } from "./signed-context";
export { signBankContext } from "./signed-context";
export async function bankProviderData(
  scope: MedusaContainer,
  input: {
    resource_id: string;
    amount: number | string;
    currency_code: string;
    settings?: import("./bank-transfer").BankSettings;
  },
  _buyerData?: Record<string, unknown>,
) {
  const settings = input.settings ?? (await getBankSettings(scope));
  if (!settings.enabled)
    throw new MedusaError(
      MedusaError.Types.NOT_ALLOWED,
      "Bank transfer is disabled",
    );
  const config = scope.resolve<{
    projectConfig: { http: { jwtSecret?: string }; jwtSecret?: string };
  }>(ContainerRegistrationKeys.CONFIG_MODULE);
  const secret =
    config.projectConfig.http?.jwtSecret ??
    config.projectConfig.jwtSecret ??
    "";
  const signed = signBankContext(
    {
      resource_id: input.resource_id,
      amount: new BigNumber(input.amount).numeric.toString(),
      currency_code: input.currency_code.toLowerCase(),
      instructions: settings.instructions,
    },
    secret,
  );
  return { bank_context: signed };
}

import type { MedusaContainer } from "@medusajs/framework/types";
import type { BankTransferAccess } from "./types";

/** Core `bankTransferAccess` for an optional Bank transfer package, registered by
 * the application (never by Core, which does not import Bank). The runtime is
 * loaded on first use so this public entry stays light for configuration files. */
export function createBankTransferAccess(
  scope: MedusaContainer,
): BankTransferAccess {
  let access: Promise<BankTransferAccess> | undefined;
  return Object.freeze({
    async assertResourceAccess(input: Parameters<BankTransferAccess["assertResourceAccess"]>[0]) {
      access ??= import("../lib/bank-transfer-access").then((runtime) =>
        runtime.createBankTransferAccess(scope),
      );
      await (await access).assertResourceAccess(input);
    },
  });
}

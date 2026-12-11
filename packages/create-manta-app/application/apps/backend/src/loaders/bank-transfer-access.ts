import { asValue } from "@medusajs/framework/awilix"
import type { LoaderOptions } from "@medusajs/framework/types"
import { createBankTransferAccess } from "../lib/bank-transfer-access"

/** Company/Buyer access for the optional Bank transfer package: Core checks the
 * persisted attribution, the current Buyer and personal ownership. Harmless when
 * Bank is absent; a Bank already given an adapter keeps it. */
export default function bankTransferAccess({ container }: Pick<LoaderOptions, "container">) {
  if (process.env.MANTA_PROFILE === "b2c" || !container.hasRegistration("bank_transfer") || container.hasRegistration("bankTransferAccess")) return
  container.register("bankTransferAccess", asValue(createBankTransferAccess(container)))
}

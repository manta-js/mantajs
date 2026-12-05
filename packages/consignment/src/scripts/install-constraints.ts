import type { ExecArgs } from "@medusajs/framework/types";
import { ContainerRegistrationKeys } from "@medusajs/framework/utils";
/** Run after medusa db:migrate. No extra business module is needed. */
export default async function installConstraints({ container }: ExecArgs) {
  const connection = container.resolve(ContainerRegistrationKeys.PG_CONNECTION);
  await connection.raw(`CREATE UNIQUE INDEX IF NOT EXISTS consignment_location_one_company
    ON consignment_company_stock_location (stock_location_id) WHERE deleted_at IS NULL`);
  console.log("Consignment location uniqueness installed");
}

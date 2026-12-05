import { Modules } from "@medusajs/framework/utils";
import type { ExecArgs } from "@medusajs/framework/types";
export default async function ({ container }: ExecArgs) {
  const result = await container
    .resolve(Modules.SEARCH)
    .reindex({ index: "b2b_company" });
  console.log(
    "Company directory native reindex completed",
    JSON.stringify(result),
  );
}

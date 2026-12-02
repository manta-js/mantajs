import { raw } from "@medusajs/framework/mikro-orm/core";

/** Apply attribution inside the native Cart query before completed/count/pagination. */
export function companyCartFilter(companyId: string) {
  const predicate = raw(
    (alias) => `exists (select 1 from b2b_cart_context ctx
      where ctx.cart_id = ${alias}.id and ctx.company_id = ? and ctx.deleted_at is null)`,
    [companyId],
  );
  return { [predicate.toString()]: [] };
}

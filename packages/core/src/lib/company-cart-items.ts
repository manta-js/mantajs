import { z } from "@medusajs/framework/zod";

const line = z.object({
  variant_id: z.string().min(1).max(100),
  quantity: z.number().int().min(1).max(10000),
}).strict();

export const companyCartItemsBody = z.union([
  line.transform((item) => ({ items: [item] })),
  z.object({ items: z.array(line).min(1).max(100) }).strict(),
]);

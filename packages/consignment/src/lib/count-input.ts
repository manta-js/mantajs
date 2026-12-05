import { z } from "@medusajs/framework/zod";
export const CreateCountSchema = z
  .object({
    stock_location_id: z.string().min(1).max(200),
    operation_key: z.string().min(1).max(200),
    lines: z
      .array(
        z
          .object({
            variant_id: z.string().min(1),
            counted: z.number().int().min(0).max(2147483647),
          })
          .strict(),
      )
      .min(1)
      .max(100),
  })
  .strict();
export type CreateCountSchema = z.infer<typeof CreateCountSchema>;
export const ExplainCountSchema = z
  .object({ reason: z.string().trim().min(1).max(2000) })
  .strict();
export type ExplainCountSchema = z.infer<typeof ExplainCountSchema>;

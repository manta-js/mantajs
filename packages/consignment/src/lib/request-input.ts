import { z } from "@medusajs/framework/zod";
export const CreateRequestSchema = z
  .object({
    stock_location_id: z.string().trim().min(1).max(200),
    operation_key: z.string().uuid(),
    lines: z
      .array(
        z
          .object({
            variant_id: z.string().trim().min(1).max(200),
            quantity: z.number().int().positive().max(2147483647),
          })
          .strict(),
      )
      .min(1)
      .max(100),
  })
  .strict();
export type CreateRequestSchema = z.infer<typeof CreateRequestSchema>;
export const EmptyActionSchema = z.object({}).strict();
export const RejectRequestSchema = z
  .object({ reason: z.string().trim().min(1).max(2000) })
  .strict();
export type RejectRequestSchema = z.infer<typeof RejectRequestSchema>;

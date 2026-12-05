import { z } from "@medusajs/framework/zod";
import { CreateRequestSchema } from "./request-input";
// Inclusive UTC calendar days. Persist midnight at both endpoints; end includes its whole day.
const day = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine(
    (s) =>
      !Number.isNaN(Date.parse(s)) &&
      new Date(s).toISOString().slice(0, 10) === s,
    "Use a real UTC date",
  );
export const CreateSalesSchema = CreateRequestSchema.extend({
  period_start: day,
  period_end: day,
})
  .strict()
  .refine(
    (s) => s.period_start <= s.period_end,
    "Period start must not follow period end",
  );
export type CreateSalesSchema = z.infer<typeof CreateSalesSchema>;

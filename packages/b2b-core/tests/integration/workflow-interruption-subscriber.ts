import fs from "node:fs/promises";
import path from "node:path";
import type { SubscriberArgs, SubscriberConfig } from "@medusajs/framework";
/** Durable observation in the disposable consumer, without changing acknowledgement. */
export default async function observe({
  event: { data },
}: SubscriberArgs<any>) {
  await fs.appendFile(
    path.join(process.env.RECOVERY_PROOF_DIR!, "BUSINESS_EVENTS.jsonl"),
    JSON.stringify({ data, pid: process.pid, at: new Date().toISOString() }) +
      "\n",
  );
}
export const config: SubscriberConfig = {
  event: "b2b.order.placed",
  context: { subscriberId: "interruption-business-observer" },
};

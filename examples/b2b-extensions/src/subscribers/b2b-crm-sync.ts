import type { SubscriberArgs, SubscriberConfig } from "@medusajs/framework";
import type { B2BEventName, B2BEventPayloads } from "@mantajs/core/extensions";

/** Events are at-least-once after commit: deduplicate on event_id. */
export type ProcessedEvents = {
  /** Reads a completed effect, never a claim made before sending. */
  has(eventId: string): Promise<boolean>;
  /** Records completion only after the external provider confirmed the effect. */
  complete(eventId: string): Promise<void>;
};

/** Demo store. Production: a table with a unique key on event_id. */
export function memoryProcessedEvents(): ProcessedEvents {
  const seen = new Set<string>();
  return {
    async has(id) {
      return seen.has(id);
    },
    async complete(id) {
      seen.add(id);
    },
  };
}

export const SYNCED_EVENTS = [
  "b2b.company.status_changed",
  "b2b.buyer.granted",
  "b2b.buyer.revoked",
] as const satisfies readonly B2BEventName[];
type SyncedEvent = (typeof SYNCED_EVENTS)[number];
export type CrmMessage = {
  event_id: string;
  name: SyncedEvent;
  payload: B2BEventPayloads[SyncedEvent];
};

/** The provider must enforce idempotency on event_id. Concurrent deliveries or a
 * crash between send and complete may call it again with the same key. A local
 * completed-event table alone cannot make an external effect exactly once. */
export function crmSyncHandler(
  processed: ProcessedEvents,
  send: (message: CrmMessage) => Promise<void>,
) {
  return async ({
    event,
  }: Pick<
    SubscriberArgs<B2BEventPayloads[SyncedEvent]>,
    "event"
  >): Promise<"sent" | "duplicate"> => {
    const payload = event.data;
    if (payload.schema_version !== 1)
      throw new Error(`Unsupported B2B event schema: ${payload.schema_version}`);
    if (await processed.has(payload.event_id)) return "duplicate";
    await send({
      event_id: payload.event_id,
      name: event.name as SyncedEvent,
      payload,
    });
    await processed.complete(payload.event_id);
    return "sent";
  };
}

const processed = memoryProcessedEvents();
const handler = crmSyncHandler(processed, async () => {
  // Replace with the CRM client; keep it idempotent on event_id too.
});

export default async function b2bCrmSync(
  args: SubscriberArgs<B2BEventPayloads[SyncedEvent]>,
) {
  await handler(args);
}

export const config: SubscriberConfig = {
  event: [...SYNCED_EVENTS],
};

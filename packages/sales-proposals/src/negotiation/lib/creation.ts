import type { MedusaContainer } from "@medusajs/framework/types";
import { service } from "./context";

/** Creation of a proposition on a fresh native draft. An ambiguous failure is reconciled by
 * draft_order_id: a linked proposition is kept and returned, its draft too. Only a confirmed
 * absence of any proposition lets the draft go; an unreadable state removes nothing. A crash
 * of the process itself between draft and proposition is not covered here (T6). */
export async function createLinkedProposition<T>(
  scope: MedusaContainer,
  draftOrderId: string,
  create: () => Promise<T>,
  discardDraft: () => Promise<unknown>,
): Promise<T> {
  try {
    return await create();
  } catch (error) {
    let linked: any;
    try {
      [linked] = await service(scope).listPropositions(
        { draft_order_id: draftOrderId },
        { take: 1 },
      );
    } catch {
      throw error;
    }
    if (linked) return linked as T;
    await discardDraft().catch(() => undefined);
    throw error;
  }
}

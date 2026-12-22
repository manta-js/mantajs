import {
  Admin,
  type Client,
  type FetchArgs,
  type FetchInput,
} from "@medusajs/js-sdk";
import { negotiationRequestPath } from "./paths";
import { createAdminSdk } from "../lib/client";

/** Headless native SDK. Its revision state belongs to this editor instance, not UI globals. */
export function createNegotiationSdk(negotiationId: string, draftId: string) {
  const sdk = createAdminSdk();
  let revision: number | undefined;
  let writes: Promise<unknown> = Promise.resolve();
  let failureGeneration = 0;
  const client: Client = Object.create(sdk.client, {
    fetch: {
      value: async <T>(input: FetchInput, init?: FetchArgs) => {
        const path =
          typeof input === "string"
            ? negotiationRequestPath(input, negotiationId, draftId)
            : input;
        const native =
          typeof path === "string" &&
          path.startsWith(
            `/admin/b2b/sales-proposals/${encodeURIComponent(negotiationId)}/native/`,
          );
        const writing =
          native &&
          init?.method &&
          !["GET", "HEAD"].includes(String(init.method).toUpperCase());
        const execute = async () => {
          if (writing && revision === undefined) {
            const initial = await sdk.client.fetch<{
              proposition_revision: number;
            }>(
              negotiationRequestPath(
                `/admin/orders/${draftId}`,
                negotiationId,
                draftId,
              ),
            );
            if (
              Number.isSafeInteger(initial.proposition_revision) &&
              initial.proposition_revision > 0
            )
              revision = Math.max(revision ?? 0, initial.proposition_revision);
          }
          if (writing && revision === undefined)
            throw new Error(
              "Reload the negotiation to obtain its current revision",
            );
          const headers = new Headers(init?.headers as HeadersInit);
          if (writing)
            headers.set("x-b2b-proposition-revision", String(revision));
          const result = await sdk.client.fetch<
            T & { proposition_revision?: number }
          >(path, { ...init, headers: Object.fromEntries(headers.entries()) });
          if (
            native &&
            typeof result?.proposition_revision === "number" &&
            Number.isSafeInteger(result.proposition_revision) &&
            result.proposition_revision > 0
          )
            revision = Math.max(revision ?? 0, result.proposition_revision);
          return result;
        };
        if (!writing) return execute();
        // Native line auto-save and the form's Save can arrive in the same tick.
        // Order only this editor's writes, reading the revision when dispatched.
        const generation = failureGeneration;
        const pending = writes.then(async () => {
          // A Save already queued before an auto-save error is not an explicit
          // recovery action. Never commit the old values on the user's behalf.
          if (generation !== failureGeneration)
            throw new Error(
              "An earlier edit failed. Review the error and reload before saving again.",
            );
          try {
            return await execute();
          } catch (error) {
            failureGeneration++;
            throw error;
          }
        });
        writes = pending.then(
          () => undefined,
          () => undefined,
        );
        return pending;
      },
    },
  });
  return { client, admin: new Admin(client) };
}

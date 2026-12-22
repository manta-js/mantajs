import { createHash } from "node:crypto";
import type { MedusaContainer } from "@medusajs/framework/types";
import {
  ContainerRegistrationKeys,
  MedusaError,
  Modules,
} from "@medusajs/framework/utils";
import { requireCompany } from "@mantajs/core/lib/context";
import { raw } from "@medusajs/framework/mikro-orm/core";
import { assertNegotiationOrigin, negotiationFeatures } from "./features";
import type PropositionService from "../../modules/b2b-proposition-management/service";
import { withPropositionLease } from "./lease";
import type OfferDeliveryService from "../../modules/b2b-offer-delivery/service";

const moduleKey = "b2b_offer_delivery";
function delivery(scope: MedusaContainer) {
  let service: OfferDeliveryService | undefined;
  try {
    service = scope.resolve<OfferDeliveryService>(moduleKey);
  } catch {
    /* optional module */
  }
  if (!service)
    throw new MedusaError(
      MedusaError.Types.NOT_ALLOWED,
      "Offer email delivery is not configured",
      "offer_delivery_not_configured",
    );
  return service;
}
async function template(service: OfferDeliveryService) {
  const value = await service.emailTemplate();
  if (!value)
    throw new MedusaError(
      MedusaError.Types.NOT_ALLOWED,
      "Offer email delivery is not configured",
      "offer_delivery_not_configured",
    );
  return value;
}
async function proposition(
  scope: MedusaContainer,
  companyId: string,
  id: string,
) {
  await scope.resolve<any>("b2b_core").retrieveCompany(companyId);
  const p = await scope
    .resolve<any>("b2b_proposition_management")
    .retrieveProposition(id)
    .catch(() => null);
  if (!p || p.company_id !== companyId)
    throw new MedusaError(MedusaError.Types.NOT_FOUND, "Proposition not found");
  assertNegotiationOrigin(scope, p.origin);
  return p;
}
function available(p: any, revision: number) {
  return (
    p.status === "published" &&
    !!p.published_snapshot &&
    p.revision === revision &&
    (!p.expires_at || Date.parse(String(p.expires_at)) > Date.now())
  );
}
async function recipient(scope: MedusaContainer, p: any) {
  if (p.customer_id) await requireCompany(scope, p.company_id, p.customer_id);
  else {
    const company = await scope
      .resolve<any>("b2b_core")
      .retrieveCompany(p.company_id);
    if (company.status !== "active")
      throw new MedusaError(
        MedusaError.Types.NOT_ALLOWED,
        "Company access is not available",
      );
  }
  const { data } = await scope
    .resolve<any>(ContainerRegistrationKeys.QUERY)
    .graph({
      entity: "order",
      fields: ["id", "email", "customer_id"],
      filters: { id: p.draft_order_id },
    });
  const order = data[0];
  const email = p.published_snapshot?.email;
  if (
    !order ||
    (order.customer_id ?? null) !== (p.customer_id ?? null) ||
    typeof email !== "string" ||
    email.length > 320 ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
    email.toLowerCase() !== String(order.email ?? "").toLowerCase()
  )
    throw new MedusaError(
      MedusaError.Types.NOT_ALLOWED,
      "The published contact is no longer available",
      "offer_delivery_contact_changed",
    );
  return email;
}
export function offerDeliveryView(row: any) {
  return {
    id: row.id,
    revision: row.revision,
    channel: row.channel,
    state: row.state,
    created_at: row.created_at,
    submitted_at: row.submitted_at,
    last_error: row.last_error,
  };
}
export async function listOfferDeliveries(
  scope: MedusaContainer,
  companyId: string,
  propositionId: string,
) {
  await proposition(scope, companyId, propositionId);
  return (
    await delivery(scope).listDeliveryRequests(
      { company_id: companyId, proposition_id: propositionId },
      { take: 100, order: { created_at: "DESC" } },
    )
  ).map(offerDeliveryView);
}

export async function requestOfferDelivery(
  scope: MedusaContainer,
  companyId: string,
  propositionId: string,
  body: unknown,
  idempotencyKey: unknown,
) {
  const input = body as any;
  if (
    !input ||
    typeof input !== "object" ||
    Array.isArray(input) ||
    Object.keys(input).some((key) => !["revision", "channel"].includes(key)) ||
    !Number.isSafeInteger(input.revision) ||
    input.revision < 1 ||
    input.channel !== "email" ||
    typeof idempotencyKey !== "string" ||
    !/^[\x21-\x7e]{16,128}$/.test(idempotencyKey)
  )
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      "Provide revision, channel email and a 16 to 128 character Idempotency-Key",
    );
  const svc = delivery(scope);
  await template(svc);
  return withPropositionLease(scope, propositionId, async () => {
    const p = await proposition(scope, companyId, propositionId);
    const requestKey = createHash("sha256")
      .update(
        JSON.stringify([
          companyId,
          propositionId,
          input.revision,
          idempotencyKey,
        ]),
      )
      .digest("hex");
    const [existing] = await svc.listDeliveryRequests(
      { request_key: requestKey },
      { take: 1 },
    );
    if (existing)
      return { replayed: true, delivery_request: offerDeliveryView(existing) };
    if (!available(p, input.revision))
      throw new MedusaError(
        MedusaError.Types.CONFLICT,
        "Only the current published revision can be sent",
        "offer_delivery_revision_conflict",
      );
    await recipient(scope, p);
    const row = await svc.createDeliveryRequests({
      company_id: companyId,
      proposition_id: propositionId,
      revision: input.revision,
      channel: "email",
      request_key: requestKey,
      native_key: `b2b-offer:${requestKey}`,
      state: "pending",
    });
    return { replayed: false, delivery_request: offerDeliveryView(row) };
  });
}

/** Native receipts are observations, never permission to resend a failed/unknown send. */
async function recover(svc: OfferDeliveryService, row: any, receipts: any[]) {
  if (!receipts.length) return null;
  const receipt = receipts[0];
  const state =
    receipts.length !== 1
      ? "requires_review"
      : receipt.status === "success"
        ? "submitted"
        : receipt.status === "failure"
          ? "failed"
          : "requires_review";
  return svc.updateDeliveryRequests({
    id: row.id,
    state,
    notification_id: receipt.id,
    last_error:
      state === "submitted"
        ? null
        : state === "failed"
          ? "offer_delivery_provider_failed"
          : "offer_delivery_outcome_unknown",
    ...(state === "submitted" ? { submitted_at: new Date() } : {}),
  });
}
export async function processOfferDelivery(scope: MedusaContainer, id: string) {
  const svc = delivery(scope);
  const initial = await svc.retrieveDeliveryRequest(id);
  return withPropositionLease(scope, initial.proposition_id, async () => {
    const row = await svc.retrieveDeliveryRequest(id);
    if (!["pending", "requires_review"].includes(row.state)) return row;
    // A missing business origin pauses delivery. Keep its durable state and
    // reconcile any native receipt when the origin is available again.
    const enabled = negotiationFeatures(scope);
    if (!enabled.customer && !enabled.merchant) return row;
    if (!enabled.customer || !enabled.merchant) {
      const owner = await scope
        .resolve<PropositionService>("b2b_proposition_management")
        .retrieveProposition(row.proposition_id, { select: ["origin"] });
      if (owner.origin !== (enabled.customer ? "customer" : "merchant")) return row;
    }
    let native: any;
    try {
      native = scope.resolve<any>(Modules.NOTIFICATION);
    } catch {
      /* no notification module */
    }
    if (!native)
      return svc.updateDeliveryRequests({
        id,
        state: row.state === "pending" ? "failed" : "requires_review",
        last_error: "offer_delivery_not_configured",
      });
    // A read failure is unknown: stop instead of calling a provider blindly.
    let receipts: any[];
    try {
      receipts = await native.listNotifications(
        { idempotency_key: row.native_key },
        { take: 2 },
      );
    } catch {
      return svc.updateDeliveryRequests({
        id,
        state: "requires_review",
        last_error: "offer_delivery_outcome_unknown",
      });
    }
    const recovered = await recover(svc, row, receipts);
    if (recovered) return recovered;
    if (row.state !== "pending") return row;
    let p: any, to: string, emailTemplate: string;
    try {
      emailTemplate = await template(svc);
    } catch {
      return svc.updateDeliveryRequests({
        id,
        state: "failed",
        last_error: "offer_delivery_not_configured",
      });
    }
    try {
      p = await proposition(scope, row.company_id, row.proposition_id);
      if (!available(p, row.revision))
        throw new MedusaError(
          MedusaError.Types.CONFLICT,
          "Offer revision superseded",
        );
      to = await recipient(scope, p);
    } catch {
      return svc.updateDeliveryRequests({
        id,
        state: "superseded",
        last_error: "offer_delivery_no_longer_available",
      });
    }
    let content;
    try {
      content = await svc.emailContent({
        company_id: p.company_id,
        proposition_id: p.id,
        revision: row.revision,
      });
    } catch {
      return svc.updateDeliveryRequests({
        id,
        state: "failed",
        last_error: "offer_delivery_template_failed",
      });
    }
    // Durable before the external effect: a crash or receipt-write failure cannot resend.
    await svc.updateDeliveryRequests({
      id,
      state: "requires_review",
      last_error: "offer_delivery_outcome_unknown",
    });
    try {
      await native.createNotifications({
        to,
        channel: "email",
        template: emailTemplate,
        ...(content ? { content } : {}),
        idempotency_key: row.native_key,
        data: {
          company_id: p.company_id,
          proposition_id: p.id,
          revision: row.revision,
        },
      });
    } catch {
      /* Inspect durable native receipt; never persist provider exception contents. */
    }
    try {
      const result = await recover(
        svc,
        row,
        await native.listNotifications(
          { idempotency_key: row.native_key },
          { take: 2 },
        ),
      );
      if (result) return result;
    } catch {
      /* Uncertain effect remains requires_review. */
    }
    return svc.retrieveDeliveryRequest(id);
  });
}

export async function processPendingOfferDeliveries(
  scope: MedusaContainer,
  limit = 25,
) {
  if (!Number.isInteger(limit) || limit < 1 || limit > 100)
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      "Delivery batch limit must be 1 to 100",
    );
  let svc: OfferDeliveryService;
  try {
    svc = delivery(scope);
  } catch {
    return;
  }
  const enabled = negotiationFeatures(scope);
  if (!enabled.customer && !enabled.merchant) return;
  // Filter before LIMIT so paused requests cannot starve the active origin.
  // The ORM consumes each raw predicate once, including on the review pass.
  const activeOrigin = () => {
    if (enabled.customer && enabled.merchant) return {};
    const predicate = raw(
      (alias) =>
        `exists (select 1 from b2b_proposition p where p.id = ${alias}.proposition_id and p.deleted_at is null and p.origin = ?)`,
      [enabled.customer ? "customer" : "merchant"],
    );
    return { [predicate.toString()]: [] };
  };
  // Recovery is read-only with respect to providers; finite batches avoid unbounded claims.
  const rows = await svc.listDeliveryRequests(
    { state: "pending", ...activeOrigin() },
    { take: limit, order: { created_at: "ASC" } },
  );
  if (rows.length < limit)
    rows.push(
      ...(await svc.listDeliveryRequests(
        { state: "requires_review", ...activeOrigin() },
        { take: limit - rows.length, order: { updated_at: "ASC" } },
      )),
    );
  for (const row of rows) {
    try {
      await processOfferDelivery(scope, row.id);
    } catch {
      /* Lease busy/database outage: leave durable state for a later pass. */
    }
  }
}

export async function deliveryCapabilities(scope: MedusaContainer) {
  if (
    typeof scope.hasRegistration === "function" &&
    !scope.hasRegistration(moduleKey)
  )
    return { email_enabled: false };
  const svc = scope.resolve<OfferDeliveryService | undefined>(moduleKey, {
    allowUnregistered: true,
  });
  return { email_enabled: !!svc && !!(await svc.emailTemplate()) };
}

/** The publication owns the email request, even if the browser leaves immediately.
 * The existing scheduler can recover a pending request after interruption. */
export async function publicationEmail(
  scope: MedusaContainer,
  proposal: { company_id: string; id: string; revision: number },
  notify?: boolean,
) {
  if (notify === false) return { state: "skipped" };
  try {
    if (!(await deliveryCapabilities(scope)).email_enabled) return { state: "disabled" };
    const { delivery_request } = await requestOfferDelivery(
      scope, proposal.company_id, proposal.id,
      { revision: proposal.revision, channel: "email" },
      "publication-email-v1",
    );
    const result = await processOfferDelivery(scope, delivery_request.id);
    return offerDeliveryView(result);
  } catch {
    // The publication has committed. Do not retry publication or assume delivery.
    return { state: "unconfirmed" };
  }
}

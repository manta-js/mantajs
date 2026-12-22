import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { MedusaError } from "@medusajs/framework/utils";
import { assertSalesCompany } from "@mantajs/core/sales-scope";
import { storeCompanyId } from "@mantajs/core/extensions";
import { service } from "./context";
import { lifecycleOf } from "./lifecycle";
import { getQuoteSettings } from "./quote-settings";

type Handler = (req: MedusaRequest, res: MedusaResponse) => unknown;
function key(value: unknown): string {
  if (typeof value !== "string" || !value || value.length > 120)
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      "A valid reference is required",
    );
  return value;
}

/** Store always uses the selected company, even for an existing proposal.
 * The underlying handlers verify the buyer and scope every lookup to it. */
export function storeProposalEndpoint(handler: Handler, action: string) {
  const endpoint = proposalEndpoint(handler, action);
  return async (req: MedusaRequest, res: MedusaResponse) => {
    const scoped = Object.create(req) as MedusaRequest;
    scoped.params = { ...req.params, company_id: storeCompanyId(req) };
    return endpoint(scoped, res);
  };
}

/** Resolve the tenant from the stored resource, never from an admin write body. */
export function proposalEndpoint(handler: Handler, action: string) {
  return async (req: MedusaRequest, res: MedusaResponse) => {
    const params = { ...req.params };
    const body = req.body as Record<string, unknown> | undefined;
    const publishing = req.method === "POST" && action === "publish";
    const options =
      publishing || (req.method === "POST" && action === "requestChange")
        ? await getQuoteSettings(req.scope)
        : undefined;
    if (
      (req.method === "POST" && action === "quoteMessage") ||
      (action === "requestChange" && options && !options.changes)
    )
      throw new MedusaError(
        MedusaError.Types.FORBIDDEN,
        "This action is disabled",
      );
    // An existing private draft is still a new merchant initiation. A revision
    // of an already shared offer or a buyer request remains publishable.
    const checkInitiation = publishing && !options?.merchant_initiated;
    if (params.proposition_id && (!params.company_id || checkInitiation)) {
      const [proposal] = await service(req.scope).listPropositions(
        { id: key(params.proposition_id) },
        { take: 1 },
      );
      if (!proposal || (params.company_id && params.company_id !== proposal.company_id))
        throw new MedusaError(
          MedusaError.Types.NOT_FOUND,
          "Sales proposal not found",
        );
      await assertSalesCompany(req.scope, proposal.company_id);
      if (checkInitiation && !proposal.source_cart_id && lifecycleOf(proposal).stage === "preparation")
        throw new MedusaError(
          MedusaError.Types.FORBIDDEN,
          "Merchant initiation is disabled",
        );
      params.company_id = proposal.company_id;
      params.id ??= proposal.id;
    }
    const scoped = Object.create(req) as MedusaRequest;
    scoped.params = params;
    if (
      action === "adminCollection" &&
      req.query.draft_order_id !== undefined
    ) {
      params.id = key(req.query.draft_order_id);
    }
    if (action === "transferPreview") params.cart_id = key(req.query.cart_id);
    if (
      action === "transferPreview" ||
      action === "transferList" ||
      action === "transferCreate"
    ) {
      if (!params.company_id) {
        params.company_id = key(
          req.method === "POST" ? body?.company_id : req.query.company_id,
        );
        await assertSalesCompany(req.scope, params.company_id);
        if (body) {
          const { company_id, ...input } = body;
          scoped.body = input;
        }
      }
    }
    if (action === "adminTransferDetail") {
      const transfer = await service(req.scope).retrieveCartTransfer(
        key(params.transfer_id),
      );
      await assertSalesCompany(req.scope, transfer.company_id);
      params.company_id = transfer.company_id;
    }
    if (action === "shareCompanyDraft") {
      const { draft_order_id, ...input } = body ?? {};
      params.id = key(draft_order_id);
      scoped.body = input;
    }
    const json = res.json.bind(res);
    res.json = ((value: any) => {
      if (!value || typeof value !== "object") return json(value);
      const { proposition, propositions, ...rest } = value;
      return json({
        ...rest,
        ...(proposition !== undefined ? { sales_proposal: proposition } : {}),
        ...(propositions !== undefined
          ? { sales_proposals: propositions }
          : {}),
      });
    }) as typeof res.json;
    return handler(scoped, res);
  };
}

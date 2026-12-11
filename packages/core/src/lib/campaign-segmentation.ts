import type { MedusaRequest, MedusaResponse, MedusaNextFunction } from "@medusajs/framework/http";
import { ContainerRegistrationKeys, MedusaError } from "@medusajs/framework/utils";
import { raw } from "@medusajs/framework/mikro-orm/core";
import { b2bPromotionFilter, b2cPromotionFilter } from "./commercial-segmentation";
import { segmentedResourceId, notFound } from "./native-segmentation";

type Channel = "b2b" | "b2c";

function businessPromotionSql(alias: string) {
  return `(exists (
      select 1 from promotion_promotion_rule l
      join promotion_rule r on r.id = l.promotion_rule_id
      where l.promotion_id = ${alias}.id and r.deleted_at is null
      and r.attribute in ('company_id', 'company_group_ids', 'company_audience')
    ) or (exists (
      select 1 from promotion_promotion_rule l
      join promotion_rule r on r.id = l.promotion_rule_id
      join promotion_rule_value v on v.promotion_rule_id = r.id
      where l.promotion_id = ${alias}.id and r.deleted_at is null and v.deleted_at is null
      and r.attribute = 'commerce_type' and v.value = 'b2b'
    ) and not exists (
      select 1 from promotion_promotion_rule l
      join promotion_rule r on r.id = l.promotion_rule_id
      join promotion_rule_value v on v.promotion_rule_id = r.id
      where l.promotion_id = ${alias}.id and r.deleted_at is null and v.deleted_at is null
      and r.attribute = 'commerce_type' and v.value = 'b2c'
    )))`;
}
function businessPromotionFilter() {
  const condition = raw((alias) => businessPromotionSql(alias));
  return { [condition.toString()]: [] };
}

/** Legacy inference is deliberately narrow: at least one exclusively business
 * promotion and no personal/shared promotion. Empty or mixed unmarked campaigns
 * stay native. No historical campaign is rewritten or deleted. */
export function campaignFilter(channel: Channel) {
  const condition = raw((alias) => {
    const hasContext = `exists (select 1 from b2b_campaign_context c where c.campaign_id = ${alias}.id and c.deleted_at is null)`;
    const b2bContext = `exists (select 1 from b2b_campaign_context c where c.campaign_id = ${alias}.id and c.commerce_type = 'b2b' and c.deleted_at is null)`;
    const businessPromo = businessPromotionSql("p");
    const inferred = `(exists (select 1 from promotion p where p.campaign_id = ${alias}.id and p.deleted_at is null)
      and not exists (select 1 from promotion p where p.campaign_id = ${alias}.id and p.deleted_at is null and not ${businessPromo}))`;
    const business = `(${b2bContext} or (not ${hasContext} and ${inferred}))`;
    return channel === "b2b" ? business : `(not ${business})`;
  });
  return { [condition.toString()]: [] };
}

async function campaignExists(req: MedusaRequest, id: string, channel: Channel) {
  const { data } = await req.scope.resolve(ContainerRegistrationKeys.QUERY).graph({
    entity: "campaign", fields: ["id"], filters: { id, ...campaignFilter(channel) },
  });
  if (!data.some((row: { id: string }) => row.id === id)) throw notFound("Campaign not found in this purchase context");
}
/** Native field selection can omit relation IDs. Add only the identities needed
 * to scope the selected commercial relations before the native query executes. */
export function commercialIdentityFields(req: MedusaRequest, _res: MedusaResponse, next: MedusaNextFunction) {
  const fields = req.queryConfig?.fields;
  if (fields) {
    const selected = fields.map((field) => field.replace(/^[+*-]+/, ""));
    const identities = [
      ...(selected.some((field) => field === "campaign" || field.startsWith("campaign.")) ? ["campaign.id"] : []),
      ...(selected.some((field) => field === "promotions" || field.startsWith("promotions.")) ? ["promotions.id"] : []),
    ];
    req.queryConfig.fields = [...new Set([...fields, ...identities])];
  }
  return next();
}
export function campaignList(channel: Channel) {
  return (req: MedusaRequest, res: MedusaResponse, next: MedusaNextFunction) => {
    res.setHeader("Cache-Control", "private, no-store");
    req.filterableFields = { ...req.filterableFields, ...campaignFilter(channel) };
    return next();
  };
}
export function campaignResource(channel: Channel) {
  return async (req: MedusaRequest, _res: MedusaResponse, next: MedusaNextFunction) => {
    const id = segmentedResourceId(req.originalUrl, /^\/admin\/(?:b2b\/)?campaigns\//i);
    if (id) await campaignExists(req, id, channel);
    return next();
  };
}
export function promotionCampaign(channel: Channel) {
  return async (req: MedusaRequest, _res: MedusaResponse, next: MedusaNextFunction) => {
    const body = req.validatedBody as any;
    if (body.campaign_id) {
      if (channel === "b2b" && req.params?.id) {
        const { data } = await req.scope.resolve(ContainerRegistrationKeys.QUERY).graph({
          entity: "promotion", fields: ["id"], filters: { id: req.params.id, ...businessPromotionFilter() },
        });
        if (!data.some((row: { id: string }) => row.id === req.params.id))
          throw new MedusaError(MedusaError.Types.INVALID_DATA, "Use a business-only promotion before selecting a business campaign");
      }
      await campaignExists(req, body.campaign_id, channel);
    }
    return next();
  };
}
export function campaignPromotions(channel: Channel) {
  return async (req: MedusaRequest, _res: MedusaResponse, next: MedusaNextFunction) => {
    const body = req.validatedBody as { add?: string[]; remove?: string[] };
    const add = [...new Set(body.add ?? [])];
    const remove = [...new Set(body.remove ?? [])];
    if (add.length) {
      const { data } = await req.scope.resolve(ContainerRegistrationKeys.QUERY).graph({
        entity: "promotion", fields: ["id", "campaign_id"],
        filters: { id: add, campaign_id: null, ...(channel === "b2b" ? businessPromotionFilter() : b2cPromotionFilter()) },
      });
      if (data.length !== add.length || data.some((row: any) => row.campaign_id))
        throw new MedusaError(MedusaError.Types.INVALID_DATA, "Choose unattached promotions from the same purchase context as the campaign");
    }
    if (remove.length) {
      const { data } = await req.scope.resolve(ContainerRegistrationKeys.QUERY).graph({
        entity: "promotion", fields: ["id", "campaign_id"],
        filters: { id: remove, campaign_id: req.params.id, ...(channel === "b2b" ? b2bPromotionFilter() : b2cPromotionFilter()) },
      });
      if (data.length !== remove.length || data.some((row: any) => row.campaign_id !== req.params.id))
        throw new MedusaError(MedusaError.Types.INVALID_DATA, "Removed promotions must belong to this campaign");
    }
    return next();
  };
}

/** Scope embedded native relations as well as dedicated promotion lists. Legacy
 * mixed campaigns can retain their native budget without exposing B2B promotions
 * through an explicit ?fields=+promotions.* expansion. */
export function campaignResponse(channel: Channel) {
  return (_req: MedusaRequest, res: MedusaResponse, next: MedusaNextFunction) => {
    const json = res.json.bind(res);
    res.json = ((body: any) => {
      const campaigns = body?.campaign ? [body.campaign] : body?.campaigns ?? [];
      const ids = [...new Set(campaigns.flatMap((campaign: any) => (campaign.promotions ?? []).map((p: any) => p.id)))];
      if (!ids.length) return json(body);
      void _req.scope.resolve(ContainerRegistrationKeys.QUERY).graph({
        entity: "promotion", fields: ["id"],
        filters: { id: ids, ...(channel === "b2b" ? b2bPromotionFilter() : b2cPromotionFilter()) },
      }).then(({ data }: any) => {
        const allowed = new Set(data.map((row: any) => row.id));
        for (const campaign of campaigns) {
          if (!campaign.promotions) continue;
          const originalCount = campaign.promotions.length;
          campaign.promotions = campaign.promotions.filter((p: any) => allowed.has(p.id));
          if (campaign.promotions.length !== originalCount)
            campaign.manta_context_warning = "This legacy campaign contains promotions from another purchase context. Review those promotions in their own commerce space before splitting or changing the campaign.";
        }
        json(body);
      }).catch(next);
      return res;
    }) as typeof res.json;
    return next();
  };
}

export { campaignExists as requireCampaignChannel };

/** An exclusive business promotion can predate Core while still belonging to a
 * mixed native campaign. Preserve the association ID for explicit repair, but
 * do not return the other context's campaign data or manufacture a B2B link. */
export function promotionResponse(channel: Channel) {
  return (req: MedusaRequest, res: MedusaResponse, next: MedusaNextFunction) => {
    const json = res.json.bind(res);
    res.json = ((body: any) => {
      const promotions = body?.promotion ? [body.promotion] : body?.promotions ?? [];
      for (const promotion of promotions)
        if (promotion.campaign && !promotion.campaign.id)
          promotion.campaign = { manta_context_warning: "Campaign identity is unavailable in this purchase context. Reload the promotion before changing its campaign." };
      const ids = [...new Set(promotions.flatMap((promotion: any) => promotion.campaign?.id ? [promotion.campaign.id] : []))];
      if (!ids.length) return json(body);
      void req.scope.resolve(ContainerRegistrationKeys.QUERY).graph({
        entity: "campaign", fields: ["id"], filters: { id: ids, ...campaignFilter(channel) },
      }).then(({ data }: any) => {
        const allowed = new Set(data.map((campaign: any) => campaign.id));
        for (const promotion of promotions) {
          if (!promotion.campaign?.id || allowed.has(promotion.campaign.id)) continue;
          promotion.campaign = { id: promotion.campaign.id,
            manta_context_warning: "This legacy campaign belongs to another purchase context. Choose a campaign from this context, or detach the promotion before changing its availability.",
          };
        }
        json(body);
      }).catch(next);
      return res;
    }) as typeof res.json;
    return next();
  };
}

import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import {
  MedusaError,
  Modules,
  ContainerRegistrationKeys,
} from "@medusajs/framework/utils";
import { z } from "@medusajs/framework/zod";
import { validateTariff, totalWeight } from "./rules";
import { liveItems } from "./items";
const tariff = z
  .object({
    currency_code: z.string().regex(/^[a-z]{3}$/),
    is_tax_inclusive: z.boolean(),
    zones: z
      .array(
        z
          .object({
            name: z.string().trim().min(1),
            countries: z.array(z.string().regex(/^[a-z]{2}$/)).min(1),
            bands: z
              .array(
                z
                  .object({
                    min_weight: z.number().nonnegative(),
                    max_weight: z.number().positive(),
                    amount: z.number().nonnegative(),
                  })
                  .strict(),
              )
              .min(1),
          })
          .strict(),
      )
      .min(1),
  })
  .strict();
function body(schema: any, req: MedusaRequest): any {
  const result = schema.safeParse(req.body);
  if (!result.success)
    throw new MedusaError(MedusaError.Types.INVALID_DATA, result.error.message);
  return result.data;
}
const svc = (req: MedusaRequest): any => req.scope.resolve("weight_shipping");
async function guarded(fn: () => Promise<any>) {
  try {
    return await fn();
  } catch (error: any) {
    if (error instanceof MedusaError) throw error;
    throw new MedusaError(MedusaError.Types.INVALID_DATA, error.message);
  }
}
export async function cards(req: MedusaRequest, res: MedusaResponse) {
  return guarded(async () => {
    if (req.method === "GET") {
      const [rate_cards, count] = await svc(req).listAndCountWeightRateCards(
        {},
        { take: 100, order: { created_at: "DESC" } },
      );
      return res.json({ rate_cards, count });
    }
    const { name, ...data } = body(
      tariff.extend({ name: z.string().trim().min(1).max(200) }),
      req,
    );
    validateTariff(data);
    const rate_card = await svc(req).createWeightRateCards({ name });
    try {
      const version = await svc(req).addVersion(rate_card.id, data);
      return res.status(201).json({ rate_card, version });
    } catch (error) {
      await svc(req).deleteWeightRateCards(rate_card.id);
      throw error;
    }
  });
}
export async function card(req: MedusaRequest, res: MedusaResponse) {
  return guarded(async () => {
    const service = svc(req),
      id = req.params.id;
    if (req.method === "GET")
      return res.json({
        rate_card: await service.retrieveWeightRateCard(id),
        versions: await service.listWeightRateVersions(
          { rate_card_id: id },
          { take: 100, order: { created_at: "DESC" } },
        ),
      });
    if (req.method === "DELETE") {
      await service.updateWeightRateCards({ id, archived: true });
      return res.status(204).send();
    }
    return res.json({
      rate_card: await service.updateWeightRateCards({
        id,
        ...body(
          z
            .object({
              name: z.string().trim().min(1).max(200).optional(),
              archived: z.boolean().optional(),
            })
            .strict(),
          req,
        ),
      }),
    });
  });
}
export async function versions(req: MedusaRequest, res: MedusaResponse) {
  return guarded(async () =>
    res.status(201).json({
      version: await svc(req).addVersion(req.params.id, body(tariff, req)),
    }),
  );
}
export async function publish(req: MedusaRequest, res: MedusaResponse) {
  return guarded(async () => {
    const { version_id } = body(
      z.object({ version_id: z.string().min(1) }).strict(),
      req,
    );
    const rate_card = await req.scope
      .resolve(Modules.LOCKING)
      .execute(`weight-shipping-publication:${req.params.id}`, () =>
        svc(req).publishVersion(req.params.id, version_id),
      );
    return res.json({ rate_card });
  });
}
export async function calculate(req: MedusaRequest, res: MedusaResponse) {
  return guarded(async () => {
    const input = body(
      z
        .object({
          rate_card_id: z.string().min(1),
          version_id: z.string().optional(),
          country_code: z.string().regex(/^[a-zA-Z]{2}$/),
          currency_code: z.string().regex(/^[a-zA-Z]{3}$/),
          items: z
            .array(
              z
                .object({
                  variant_id: z.string().min(1),
                  quantity: z.number().int().positive(),
                })
                .strict(),
            )
            .min(1),
        })
        .strict(),
      req,
    );
    const items = await liveItems(
      req.scope.resolve(ContainerRegistrationKeys.QUERY),
      input.items,
    );
    return res.json({
      quote: await svc(req).calculate(
        input.rate_card_id,
        input.version_id,
        input.country_code,
        input.currency_code,
        totalWeight(items),
      ),
    });
  });
}

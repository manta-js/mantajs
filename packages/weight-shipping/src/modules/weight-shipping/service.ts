import { MedusaError } from "@medusajs/framework/utils";
import { MedusaService } from "@medusajs/framework/utils";
import { WeightRateCard, WeightRateVersion } from "./models";
import { quote, validateTariff, type Tariff } from "../../lib/rules";
export default class WeightShippingService extends MedusaService({
  WeightRateCard,
  WeightRateVersion,
}) {
  async addVersion(rate_card_id: string, tariff: Tariff) {
    const card = await this.retrieveWeightRateCard(rate_card_id);
    if (card.archived)
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        "Rate card is archived",
      );
    validateTariff(tariff);
    return this.createWeightRateVersions({
      rate_card_id,
      tariff: JSON.parse(JSON.stringify(tariff)),
    });
  }
  /** Admin serializes publications with weight-shipping-publication:<rate_card_id>.
   * Trusted server integrations calling directly must acquire that same lock. */
  async publishVersion(rate_card_id: string, version_id: string) {
    const version = await this.retrieveWeightRateVersion(version_id);
    const card = await this.retrieveWeightRateCard(rate_card_id);
    if (version.rate_card_id !== rate_card_id || card.archived)
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        "Version does not belong to an active card",
      );
    validateTariff(version.tariff as Tariff);
    const [published] = await this.listWeightRateVersions(
      { rate_card_id, published_at: { $ne: null } },
      { take: 1 },
    );
    if (published) {
      const basis = published.tariff as Tariff;
      const next = version.tariff as Tariff;
      if (
        basis.currency_code !== next.currency_code ||
        basis.is_tax_inclusive !== next.is_tax_inclusive
      )
        throw new MedusaError(
          MedusaError.Types.INVALID_DATA,
          "A published rate card must retain its currency and tax basis; create a separate rate card for a different currency or HT/TTC basis",
        );
    }
    if (!version.published_at)
      await this.updateWeightRateVersions({
        id: version_id,
        published_at: new Date(),
      });
    return this.updateWeightRateCards({
      id: rate_card_id,
      active_version_id: version_id,
    });
  }
  async calculate(
    rate_card_id: string,
    version_id: string | undefined,
    country: string,
    currency: string,
    weight: number,
  ) {
    const card = await this.retrieveWeightRateCard(rate_card_id);
    if (card.archived && !version_id)
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        "Rate card is archived",
      );
    const id = version_id ?? card.active_version_id;
    if (!id)
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        "Rate card has no published version",
      );
    const version = await this.retrieveWeightRateVersion(id);
    if (version.rate_card_id !== rate_card_id || !version.published_at)
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        "Published rate card version required",
      );
    return {
      ...quote(version.tariff as Tariff, country, currency, weight),
      rate_card_id,
      version_id: version.id,
    };
  }
}

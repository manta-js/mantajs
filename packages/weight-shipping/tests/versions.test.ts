import test from "node:test";
import assert from "node:assert/strict";
import Service from "../src/modules/weight-shipping/service";
import { publish } from "../src/lib/admin";
const tariff = (amount: number) => ({
  currency_code: "eur",
  is_tax_inclusive: false,
  zones: [
    {
      name: "France",
      countries: ["fr"],
      bands: [{ min_weight: 0, max_weight: 5000, amount }],
    },
  ],
});
function memoryService() {
  const service: any = Object.create(Service.prototype);
  const card: any = { id: "card", active_version_id: null, archived: false };
  const versions = new Map<string, any>();
  service.retrieveWeightRateCard = async () => ({ ...card });
  service.updateWeightRateCards = async (input: any) =>
    Object.assign(card, input);
  service.retrieveWeightRateVersion = async (id: string) => {
    if (!versions.has(id)) throw new Error("Missing version");
    return { ...versions.get(id) };
  };
  service.createWeightRateVersions = async (input: any) => {
    const row = { id: `v${versions.size + 1}`, published_at: null, ...input };
    versions.set(row.id, row);
    return { ...row };
  };
  service.updateWeightRateVersions = async (input: any) =>
    Object.assign(versions.get(input.id), input);
  service.listWeightRateVersions = async (filter: any) =>
    [...versions.values()].filter(
      (v) =>
        v.rate_card_id === filter.rate_card_id &&
        (!filter.published_at || v.published_at),
    );
  return { service, card, versions };
}
test("published pins retain exact historical tariff after active revision and archival", async () => {
  const { service, card } = memoryService();
  const first = await service.addVersion("card", tariff(8.5));
  await assert.rejects(() =>
    service.calculate("card", first.id, "fr", "eur", 3000),
  );
  await service.publishVersion("card", first.id);
  const second = await service.addVersion("card", tariff(12));
  await service.publishVersion("card", second.id);
  assert.equal(
    (await service.calculate("card", undefined, "fr", "eur", 3000)).amount,
    12,
  );
  assert.equal(
    (await service.calculate("card", first.id, "fr", "eur", 3000)).amount,
    8.5,
  );
  card.archived = true;
  await assert.rejects(() =>
    service.calculate("card", undefined, "fr", "eur", 3000),
  );
  assert.equal(
    (await service.calculate("card", first.id, "fr", "eur", 3000)).amount,
    8.5,
  );
});
test("published card keeps its currency and tax basis across all future revisions", async () => {
  const { service, card, versions } = memoryService();
  const first = await service.addVersion("card", tariff(8.5));
  await service.publishVersion("card", first.id);
  for (const incompatible of [
    { ...tariff(12), is_tax_inclusive: true },
    { ...tariff(12), currency_code: "usd" },
  ]) {
    const version = await service.addVersion("card", incompatible);
    await assert.rejects(
      () => service.publishVersion("card", version.id),
      /currency and tax basis/i,
    );
    assert.equal(card.active_version_id, first.id);
    assert.equal(versions.get(version.id).published_at, null);
  }
  const compatible = await service.addVersion("card", tariff(12));
  await service.publishVersion("card", compatible.id);
  await service.publishVersion("card", first.id);
  assert.equal(
    card.active_version_id,
    first.id,
    "Compatible rollback remains possible",
  );
});
test("draft input is copied and cross-card version references fail", async () => {
  const { service, versions } = memoryService();
  const input = tariff(8.5);
  const version = await service.addVersion("card", input);
  input.zones[0].bands[0].amount = 0;
  assert.equal(versions.get(version.id).tariff.zones[0].bands[0].amount, 8.5);
  versions.get(version.id).rate_card_id = "other";
  await assert.rejects(() => service.publishVersion("card", version.id));
  await assert.rejects(() =>
    service.calculate("card", version.id, "fr", "eur", 3000),
  );
});
test("concurrent first publications cannot publish incompatible tax bases through Admin", async () => {
  const { service, card, versions } = memoryService();
  const ht = await service.addVersion("card", tariff(12));
  const ttc = await service.addVersion("card", {
    ...tariff(12),
    is_tax_inclusive: true,
  });
  let tail = Promise.resolve();
  const locking = {
    execute: async (_key: string, fn: () => Promise<unknown>) => {
      const previous = tail;
      let release!: () => void;
      tail = new Promise<void>((resolve) => {
        release = resolve;
      });
      await previous;
      try {
        return await fn();
      } finally {
        release();
      }
    },
  };
  const scope = {
    resolve: (key: string) => (key === "weight_shipping" ? service : locking),
  };
  const response = { json: (value: unknown) => value };
  const outcomes = await Promise.allSettled(
    [ht, ttc].map((version) =>
      publish(
        {
          params: { id: "card" },
          body: { version_id: version.id },
          scope,
        } as any,
        response as any,
      ),
    ),
  );
  assert.equal(outcomes.filter((r) => r.status === "fulfilled").length, 1);
  assert.equal(outcomes.filter((r) => r.status === "rejected").length, 1);
  const published = [...versions.values()].filter((v) => v.published_at);
  assert.equal(published.length, 1, "Only one tax basis becomes published");
  assert.equal(card.active_version_id, published[0].id);
});

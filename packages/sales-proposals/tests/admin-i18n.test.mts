import { readdirSync, readFileSync } from "node:fs";
import assert from "node:assert/strict";
import test from "node:test";
import i18next from "i18next";
import { createRequire } from "node:module";
const { default: resources } = createRequire(import.meta.url)(
  "../src/admin/i18n/index.ts",
) as typeof import("../src/admin/i18n/index.ts");

function messages(value: object, prefix = ""): Record<string, string[]> {
  return Object.assign(
    {},
    ...Object.entries(value).map(([key, text]) => {
      const path = prefix + key;
      if (typeof text !== "string") return messages(text, path + ".");
      assert.ok(text.trim(), path);
      return { [path]: (text.match(/{{[^}]+}}/g) || []).sort() };
    }),
  );
}

test("all 35 Medusa catalogs preserve every Sales Desk key and variable", () => {
  const base = messages(resources.en);
  assert.equal(Object.keys(resources).length, 35);
  for (const [code, locale] of Object.entries(resources)) {
    assert.deepEqual(messages(locale), base, code);
  }
});

test("changing dashboard language localizes the menu, publication and cart transfer", async () => {
  const instance = i18next.createInstance();
  await instance.init({ resources, lng: "fr-CA", fallbackLng: "en" });
  const t = instance.getFixedT(null, "translation", "b2b.negotiations");
  assert.equal(t("salesProposals"), "Sales Desk");
  assert.equal(t("publishVersion", { version: 3 }), "Publier la version 3");
  assert.equal(t("transfer.cart", { id: "cart_1" }), "Panier cart_1");
  await instance.changeLanguage("en-GB");
  assert.equal(t("publishVersion", { version: 3 }), "Publish version 3");
  assert.equal(t("atCheckout"), "Calculated at checkout");
});

test("every proposal translation key used by the dashboard is present in English", async () => {
  const instance = i18next.createInstance();
  await instance.init({ resources, lng: "en", fallbackLng: false });
  const root = new URL("../src/admin/", import.meta.url);
  const keys = new Set<string>();
  for (const file of readdirSync(root, { recursive: true, encoding: "utf8" })) {
    if (!file.endsWith(".tsx")) continue;
    const source = readFileSync(new URL(file, root), "utf8");
    for (const [, key] of source.matchAll(/"(b2b\.negotiations\.[\w.]+)"/g)) {
      if (!key.endsWith(".")) keys.add(key);
    }
  }
  assert.ok(keys.has("b2b.negotiations.publishVersion"));
  for (const key of keys) assert.ok(instance.exists(key), key);
});

test("delivery status and failure codes are translated without promising receipt", async () => {
  const instance = i18next.createInstance();
  await instance.init({ resources, lng: "fr", fallbackLng: false });
  const t = instance.getFixedT(null, "translation", "b2b.negotiations.values");
  assert.equal(t("submitted"), "Transmis au prestataire");
  assert.equal(t("requires_review"), "À vérifier");
  assert.equal(
    t("offer_delivery_outcome_unknown"),
    "L’envoi n’a pas pu être confirmé.",
  );
});

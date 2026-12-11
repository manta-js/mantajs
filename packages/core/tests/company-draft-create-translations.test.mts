import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import i18next from "i18next";
import importedTranslations from "../src/admin/i18n/index.ts";

// Node's CommonJS interop wraps this Admin default export; the bundler does not.
const translations: typeof importedTranslations = Reflect.get(importedTranslations, "default") ?? importedTranslations;

test("every Company draft creation label used by the real form resolves directly in English and French", async () => {
  const form = await readFile(new URL("../src/admin/commerce/company-draft-create-form.tsx.source", import.meta.url), "utf8");
  const keys = [...new Set([...form.matchAll(/t\("(b2b\.drafts\.create\.[^"]+)"/g)].map(match => match[1]))];
  assert.ok(keys.length >= 12, "exercise the real Company draft title, labels and hints");
  const instance = i18next.createInstance();
  await instance.init({ lng: "fr", fallbackLng: false, resources: translations });
  for (const language of ["en", "fr"]) {
    for (const key of keys) {
      const value = instance.getResource(language, "translation", key);
      assert.equal(typeof value, "string", `${language}: ${key} must have its own resource`);
      assert.ok(value.trim(), `${language}: ${key} must not be empty`);
      assert.equal(instance.t(key, { lng: language }), value);
      assert.notEqual(instance.t(key, { lng: language }), key);
    }
  }
  assert.equal(instance.t("b2b.drafts.create.title"), "Créer un brouillon de commande");
  assert.equal(instance.t("b2b.drafts.create.buyer"), "Acheteur");
});
test("Company draft Buyer guidance does not imply a registered account is required", () => {
  const english = translations.en.translation.b2b.drafts.create.buyerHint;
  const french = translations.fr.translation.b2b.drafts.create.buyerHint;
  assert.match(english, /buyer of the Company/);
  assert.doesNotMatch(english, /registered|has an account/i);
  assert.match(french, /acheteur actif de l’entreprise/);
  assert.doesNotMatch(french, /compte|inscrit/i);
});

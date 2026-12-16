import test from "node:test";
import assert from "node:assert/strict";
import { createInstance } from "i18next";
import { createRequire } from "node:module";
// The .ts plugin source loads the public CommonJS boundary; use its actual singleton.
const { initReactI18next, getI18n } = createRequire(new URL("../src/admin/i18n/index.ts", import.meta.url))("react-i18next");
import { paginationTranslations } from "../src/admin/i18n/index";

test("list pagination consumes the native Admin general translations", async () => {
  const instance = createInstance();
  await instance.use(initReactI18next).init({ lng: "en", fallbackLng: "en", resources: {
    en: { translation: { general: { of: "of", results: "results", pages: "pages", prev: "Prev", next: "Next" } } },
    fr: { translation: { general: { of: "sur", results: "résultats", pages: "pages", prev: "Précédent", next: "Suivant" } } },
  } });
  assert.equal(getI18n(), instance);
  assert.equal(paginationTranslations().prev, instance.t("general.prev"));
  assert.equal(paginationTranslations().prev, "Prev");
  await instance.changeLanguage("fr");
  assert.deepEqual(paginationTranslations(), { of: "sur", results: "résultats", pages: "pages", prev: "Précédent", next: "Suivant" });
});

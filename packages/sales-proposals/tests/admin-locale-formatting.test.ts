import assert from "node:assert/strict";
import { test } from "node:test";
import i18next from "i18next";
import { getI18n, initReactI18next, setI18n } from "react-i18next";
import { date, money } from "../src/admin/shared/lib/api";

test("commercial date and money follow the real Admin i18n bridge with a stable English fallback", async () => {
  const previous = getI18n();
  const host = i18next.createInstance();
  await host.use(initReactI18next).init({ lng: "fr-FR", fallbackLng: "en", resources: { en: { translation: {} }, fr: { translation: {} } } });
  const value = "2026-12-11T13:14:15Z";
  const amount = 1234.5;
  try {
    assert.equal(getI18n(), host);
    assert.equal(date(value), new Date(value).toLocaleString("fr-FR"));
    assert.equal(money(amount, "eur"), new Intl.NumberFormat("fr-FR", { style: "currency", currency: "eur" }).format(amount));
    assert.equal(money(amount, "usd"), new Intl.NumberFormat("fr-FR", { style: "currency", currency: "usd" }).format(amount));
    await host.changeLanguage("en-GB");
    assert.equal(date(value), new Date(value).toLocaleString("en-GB"));
    assert.equal(money(amount, "eur"), new Intl.NumberFormat("en-GB", { style: "currency", currency: "eur" }).format(amount));
    for (const language of ["invalid locale", ""]) {
      host.language = language;
      assert.equal(date(value), new Date(value).toLocaleString("en"));
      assert.equal(money(amount, "eur"), new Intl.NumberFormat("en", { style: "currency", currency: "eur" }).format(amount));
    }
    assert.equal(date(), "—");
    assert.equal(money(null), "—");
    assert.equal(money("1234.5"), "—");
  } finally {
    setI18n(previous);
  }
});

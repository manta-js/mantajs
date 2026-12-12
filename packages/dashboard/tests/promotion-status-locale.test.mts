import assert from "node:assert/strict"
import { createRequire } from "node:module"
import { fileURLToPath } from "node:url"
import test from "node:test"
import { build, stop } from "esbuild"
const require = createRequire(import.meta.url)
declare global { var __promotionLocale: { ready: boolean; language: string; calls: number } }
globalThis.__promotionLocale = { ready: false, language: "en", calls: 0 }
const source = fileURLToPath(new URL("../src/lib/promotions.ts", import.meta.url))
const result = await build({ entryPoints: [source], bundle: true, write: false, format: "esm", platform: "node", plugins: [{ name: "host-translation-boundary", setup(builder) {
  builder.onResolve({ filter: /components\/utilities\/i18n$/ }, () => ({ path: "host-i18n", namespace: "host" }))
  builder.onLoad({ filter: /.*/, namespace: "host" }, () => ({ contents: `export const i18n = { t(key) { const state=globalThis.__promotionLocale;state.calls++; if(!state.ready)return undefined; const en={"statuses.active":"Active","statuses.draft":"Draft","statuses.inactive":"Inactive","promotions.fields.campaign":"Campaign","statuses.scheduled":"Scheduled","statuses.expired":"Expired"};const fr={"statuses.active":"Actif","statuses.draft":"Brouillon","statuses.inactive":"Inactif","promotions.fields.campaign":"Campagne","statuses.scheduled":"Planifiée","statuses.expired":"Expirée"};return (state.language==='fr'?fr:en)[key]||key; } };`, loader: "js" }))
} }] })
const loaded = await import(`data:text/javascript;base64,${Buffer.from(result.outputFiles[0].text).toString("base64")}`)
stop()
test("promotion status loaded before host translations resolves its label when rendered", () => {
 assert.equal(globalThis.__promotionLocale.calls,0)
 globalThis.__promotionLocale.ready=true
 assert.deepEqual(loaded.getPromotionStatus({status:"active"}),["green","Active"])
 assert.deepEqual(loaded.getPromotionStatus({status:"draft"}),["grey","Draft"])
})
test("promotion status follows the current host locale rather than module-load locale", () => {
 globalThis.__promotionLocale.ready=true;globalThis.__promotionLocale.language="fr"
 assert.deepEqual(loaded.getPromotionStatus({status:"active"}),["green","Actif"])
 assert.deepEqual(loaded.getPromotionStatus({status:"draft",campaign:{ends_at:"2000-01-01T00:00:00Z"}}),["red","Campagne expirée"])
})

import fs from "node:fs";
import path from "node:path";
const dir = "docs/b2b-guide",
  out = dir + "/site";
const read = (f) => JSON.parse(fs.readFileSync(f, "utf8"));
const inventory = read(dir + "/native-capabilities.json"),
  guide = read(dir + "/chapters.json");
const receipts = [
  "artifacts/b2b-guide/native-common-receipt.json",
  "artifacts/b2b-guide/advanced-receipt.json",
  "artifacts/b2b-guide/commerce-receipt.json",
  "artifacts/b2b-guide/address-rollback-receipt.json",
  "artifacts/core-segmentation-audit/receipt.json",
  "artifacts/b2b-guide/remaining-receipt.json",
  "artifacts/b2b-guide/conditional-receipt.json",
  "artifacts/b2b-guide/providers-receipt.json",
  "artifacts/b2b-guide/export-receipt.json",
  "artifacts/b2b-guide/core-only-packed-receipt.json",
  "artifacts/company-catalog-parity/http.json",
  "artifacts/b2b-core-v2/company-draft-parity.json",
  "artifacts/b2b-core-v2/store-parity.json",
  "artifacts/b2b-core-v2/native-features.json",
  "artifacts/b2b-core-v2/company-groups.json",
  "artifacts/b2b-core-v2/lifecycle.json",
  "artifacts/b2b-core-v2/exchange-claim.json",
  "artifacts/b2b-core-v2/scenarios.json",
]
  .filter(fs.existsSync)
  .map((file) => ({ file, data: read(file) }));
const pattern = (p) =>
  new RegExp(
    "^" +
      p.replace(/[.*+?^$()|[\]\\]/g, "\\$&").replace(/\{[^}]+\}/g, "[^/]+") +
      "$",
  );
const specificity = (p) =>
  p.split("/").filter((s) => s && !s.includes("{")).length;
const allRoutes = [...inventory.operations, ...inventory.b2bAdditions].flatMap(
  (o) =>
    [o.path, o.mappedB2BPath].filter(Boolean).map((p) => ({
      method:
        p === o.mappedB2BPath ? (o.mappedB2BMethod ?? o.method) : o.method,
      path: p,
      score: specificity(p),
      re: pattern(p),
    })),
);
const routeScore = new Map();
const match = (op, t, alias = false) => {
  const p = (t.path || t.url || "").split("?")[0],
    template = alias ? op.mappedB2BPath : op.path;
  if (
    (alias ? (op.mappedB2BMethod ?? op.method) : op.method) !== t.method ||
    !pattern(template).test(p)
  )
    return false;
  const key = t.method + " " + p;
  if (!routeScore.has(key))
    routeScore.set(
      key,
      Math.max(
        ...allRoutes
          .filter((r) => r.method === t.method && r.re.test(p))
          .map((r) => r.score),
      ),
    );
  return specificity(template) === routeScore.get(key);
};
for (const op of [...inventory.operations, ...inventory.b2bAdditions]) {
  op.evidence = [];
  op.b2bEvidence = [];
  op.denialEvidence = [];
  for (const { file, data } of receipts) {
    const trace =
      data.trace ??
      data.responses ??
      (Array.isArray(data.checks) ? data.checks : []);
    if (data.error || data.result === "failed" || data.success === false)
      continue;
    for (const t of trace) {
      if (t.expected !== undefined && ![t.expected].flat().includes(t.status))
        continue;
      if (!match(op, t) && !(op.mappedB2BPath && match(op, t, true))) continue;
      const evidence = {
        file,
        method: t.method,
        path: t.path || t.url,
        status: t.status,
        runResult:
          data.result ?? (data.success === true ? "passed" : "recorded"),
      };
      if (t.status >= 200 && t.status < 300) {
        const target = match(op, t) ? op.evidence : op.b2bEvidence;
        if (target.length < 3) target.push(evidence);
      } else if (
        [401, 403, 404].includes(t.status) &&
        op.denialEvidence.length < 2
      )
        op.denialEvidence.push(evidence);
    }
  }
  op.prerequisites =
    op.family === "rbac" ||
    (op.path.includes("/roles") && op.family === "users")
      ? "RBAC hors périmètre courant du Core. Le module natif requiert MEDUSA_LICENSE_KEY ; activation observée bloquée par LICENSE_CHECK_ERROR."
      : op.source?.installed === false
        ? "Loyalty hors périmètre courant de Manta Core ; analyse conservée séparément."
        : ["locales", "translations"].includes(op.family)
          ? "Profil natif optionnel translation activé pour la recette."
          : ["views", "layouts", "property-labels"].includes(op.family)
            ? "Profil natif optionnel view_configurations / Settings activé pour la recette."
            : op.family === "index"
              ? "Module Index natif optionnel configuré pour la recette."
              : null;
  op.excludedFromCore =
    op.family === "rbac" ||
    (op.path.startsWith("/admin/users/") && op.path.includes("/roles")) ||
    op.source?.installed === false;
  op.proofStatus = op.excludedFromCore
    ? "OUT_OF_SCOPE"
    : op.evidence.length || op.b2bEvidence.length
      ? "HTTP_POSITIVE"
      : op.source?.installed === false
        ? "OPTIONAL_PLUGIN"
        : op.prerequisites?.includes("MEDUSA_LICENSE_KEY")
          ? "LICENSE_REQUIRED"
          : "UNVERIFIED";
}
const coverage = {
  generatedAt: new Date().toISOString(),
  version: inventory.version,
  counts: {
    ...inventory.counts,
    coreScopeOperations: inventory.operations.filter((x) => !x.excludedFromCore)
      .length,
    excludedCoreOperations: inventory.operations.filter(
      (x) => x.excludedFromCore,
    ).length,
    positiveNativeOperations: inventory.operations.filter(
      (x) => x.evidence.length,
    ).length,
    positiveCompanyEquivalentOperations: inventory.operations.filter(
      (x) => x.b2bEvidence.length,
    ).length,
    positiveEitherOperations: inventory.operations.filter(
      (x) => x.proofStatus === "HTTP_POSITIVE",
    ).length,
  },
  receipts: receipts.map(({ file, data }) => ({
    file,
    result:
      data.result ??
      (data.error || data.success === false
        ? "failed"
        : data.success === true
          ? "passed"
          : "recorded"),
    checks: Array.isArray(data.checks)
      ? data.checks.length
      : data.checks || data.trace?.length || null,
  })),
  operations: inventory.operations,
  b2bAdditions: inventory.b2bAdditions,
};
fs.mkdirSync(out, { recursive: true });
fs.writeFileSync(
  dir + "/coverage.json",
  JSON.stringify(coverage, null, 2) + "\n",
);
for (const f of [
  "coverage.json",
  "chapters.json",
  "native-capabilities.json",
  "native-guide-index.json",
])
  fs.copyFileSync(dir + "/" + f, out + "/" + f);
const esc = (s) =>
  String(s ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
const tag = (s, cls = "") => `<span class="tag ${cls}">${esc(s)}</span>`;
const status = (op) =>
  op.proofStatus === "OUT_OF_SCOPE"
    ? tag("Hors périmètre du Core", "conditional")
    : op.proofStatus === "HTTP_POSITIVE"
      ? tag("HTTP 2xx observé", "ok")
      : op.proofStatus === "OPTIONAL_PLUGIN"
        ? tag("Plugin optionnel", "conditional")
        : op.proofStatus === "LICENSE_REQUIRED"
          ? tag("Licence native requise", "conditional")
          : tag("À qualifier", "pending");
const route = (a) =>
  `<div class="endpoint"><code>${esc(a.method)} ${esc(a.path)}</code><p>${esc(a.description)}</p>${a.body ? `<pre><code>${esc(JSON.stringify(a.body, null, 2))}</code></pre>` : ""}</div>`;
const screenshots = fs.existsSync(dir + "/screenshots.json")
  ? read(dir + "/screenshots.json")
  : [];
const chapter = (c, i) =>
  `<article id="${esc(c.id)}" class="chapter"><div class="eyebrow">${i === 27 ? "ANNEXE HYBRIDE" : String(i + 1).padStart(2, "0") + " / GUIDE B2B"}</div><h2>${esc(c.title)}</h2><p class="lead">${esc(c.summary)}</p>${c.id === "hybride" ? '<p><a href="hybride.html">Ouvrir le guide complet B2C + B2B : huit chapitres pratiques →</a></p>' : ""}<ol>${c.steps.map((x) => `<li>${esc(x)}</li>`).join("")}</ol><div class="reuse"><strong>Ce que Medusa fait déjà</strong><p>${esc(c.nativeReuse)}</p></div>${screenshots
    .filter((s) => s.chapters.includes(c.id))
    .map(
      (s) =>
        `<figure><a href="assets/screenshots/${esc(s.file)}" target="_blank"><img loading="lazy" src="assets/screenshots/${esc(s.file)}" alt="${esc(s.caption)}"></a><figcaption>${esc(s.caption)} — capture du laboratoire local.</figcaption></figure>`,
    )
    .join(
      "",
    )}${c.admin.length ? `<details><summary>API Admin · ${c.admin.length} entrées expliquées</summary>${c.admin.map(route).join("")}</details>` : ""}${c.store.length ? `<details><summary>API Store · ${c.store.length} entrées expliquées</summary>${c.store.map(route).join("")}</details>` : ""}<div class="notes">${c.notes.map((x) => `<p>${esc(x)}</p>`).join("")}</div><p class="reference">Lire le guide natif : ${c.nativeGuideUrls.map((x) => `<a href="${esc(x)}" target="_blank" rel="noreferrer">${esc(x.replace("https://docs.medusajs.com/user-guide", "Medusa"))}</a>`).join(" · ")}</p><a class="back" href="#sommaire">Retour au sommaire ↑</a></article>`;
const operationRow = (op) =>
  `<tr data-scope="${op.scope}" data-proof="${op.proofStatus}" data-search="${esc([op.method, op.path, op.family, op.summary, op.mappedB2BPath].join(" ").toLowerCase())}"><td><code>${esc(op.method)}</code><br>${esc(op.scope)}</td><td><code>${esc(op.path)}</code><p>${esc(op.summary || op.family)}</p><a href="${esc(op.officialSourceUrl)}" target="_blank" rel="noreferrer">Source 2.22.5 ↗</a></td><td>${op.mappedB2BPath ? `<code>${esc(op.mappedB2BMethod ?? op.method)} ${esc(op.mappedB2BPath)}</code>${op.mappedB2BBody ? `<pre>${esc(JSON.stringify(op.mappedB2BBody, null, 2))}</pre>` : ""}` : esc(op.b2bStrategy === "identity-native" ? "Identité native conservée" : "Route native partagée")}${op.mappingNote ? `<p>${esc(op.mappingNote)}</p>` : ""}<p>${esc({ ADAPTER_SOURCE_PRESENT: "Adaptation Company disponible", ADAPTER_GAP: "Équivalent à qualifier", NATIVE_REUSE_REQUIRES_VERIFICATION: "Fonction native réutilisée", OPTIONAL_PLUGIN_NOT_QUALIFIED: "Plugin optionnel à qualifier" }[op.b2bCoverage] ?? op.b2bCoverage)}</p></td><td>${status(op)}${op.prerequisites ? `<p>${esc(op.prerequisites)}</p>` : ""}${op.evidence.length ? `<p>Natif : ${op.evidence.length} exemple(s)</p>` : ""}${op.b2bEvidence.length ? `<p>Company : ${op.b2bEvidence.length} exemple(s)</p>` : ""}<details><summary>Éléments de preuve</summary><pre>${esc(JSON.stringify({ native: op.evidence, company: op.b2bEvidence, authorization: op.denialEvidence }, null, 2))}</pre></details></td></tr>`;
const html = `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>Référence des API et capacités · Manta Core</title><link rel="stylesheet" href="assets/guide.css"></head><body><a class="skip" href="#contenu">Aller au contenu</a><aside><a class="brand" href="#sommaire"><span class="mark">M</span><span>Manta Core<small>RÉFÉRENCE TECHNIQUE</small></span></a><nav aria-label="Chapitres"><a href="#preuves">Périmètre et vérifications</a>${guide.chapters.map((c, i) => `<a href="#${esc(c.id)}"><span>${String(i + 1).padStart(2, "0")}</span>${esc(c.title)}</a>`).join("")}<a href="#api">Toutes les API</a></nav><div class="sidebar-foot">Medusa 2.22.5<br>Core 0.2.0 · laboratoire synthétique</div></aside><main id="contenu"><header><span>DOCUMENTATION / COMMERCE D’ENTREPRISE</span><a href="/">Ouvrir la boutique démo ↗</a></header><section class="intro" id="sommaire"><div class="eyebrow">ACHETER ET VENDRE ENTRE ENTREPRISES</div><h1>Référence des capacités Manta Core.</h1><p class="lead">Le guide pour utiliser les capacités natives de Medusa en B2B : comptes partagés, catalogue, tarifs, paniers, commandes et opérations après vente.</p><p>Commencez avec une boutique entièrement B2B. L’annexe finale explique comment conserver des achats B2C en parallèle, avec les mêmes produits et les mêmes moteurs Medusa.</p><div class="actions"><a class="button" href="index.html">Lire le guide pédagogique</a><a href="#api">Consulter les ${inventory.counts.total} opérations API ↓</a></div><div class="numbers"><div><strong>28</strong><span>chapitres pratiques</span></div><div><strong>${inventory.counts.admin} + ${inventory.counts.store}</strong><span>opérations Admin + Store</span></div><div><strong>61</strong><span>familles examinées</span></div></div></section><section id="preuves" class="chapter"><div class="eyebrow">LIRE LES PREUVES</div><h2>Ce qui est couvert et vérifié</h2><p>Référence : code installé et spécifications officielles du tag Medusa 2.22.5. L’inventaire de référence comprend ${inventory.counts.total} opérations, dont ${inventory.counts.installed} avec source installée dans le profil Core. RBAC et Loyalty restent hors du périmètre courant : leurs 42 opérations sont conservées uniquement comme référence native. ${inventory.counts.specOnly} opérations de la spécification restent sans source installée. ${inventory.counts.installedOnly} opérations installées ne figurent pas dans cette spécification.</p><div class="reuse"><strong>${coverage.counts.positiveEitherOperations} / ${coverage.counts.coreScopeOperations} opérations du périmètre courant avec une réponse HTTP 2xx enregistrée</strong><p>Ce chiffre est un relevé de vérification, pas une promesse de parité intégrale. Une réponse réussie ne prouve pas toutes les variantes métier. Les refus d’autorisation sont affichés séparément. Une famille documentée ne garantit pas qu’un écran existe pour chaque API.</p></div><p><a href="hybride.html">Guide complet pour vendre en B2C et B2B</a> · <a href="licences-loyalty.html">Comprendre RBAC, Loyalty et l’installation locale</a></p><p>Les paiements utilisent un fournisseur manuel de test. Les intégrations PSP réelles, le Cloud et les fonctionnalités désactivées demandent leur propre qualification. La matrice conserve les opérations non éprouvées afin de rendre les limites visibles.</p><p>Les commandes, paiements, taxes, retours, réservations et stocks restent natifs. Core ajoute Company, ses membres, adresses et groupes, le contexte d’achat et les raccords aux workflows. Les Customer restent des personnes.</p><details><summary>Reproduire et télécharger les résultats</summary><pre><code>node scripts/medusa-capability-inventory.mjs
npm run test:unit -w @mantajs/core
node scripts/company-catalog-parity.mjs
node scripts/company-store-parity.mjs
node scripts/company-draft-parity.mjs
node scripts/company-commerce-scope.mjs
node scripts/native-common-parity.mjs
node scripts/company-advanced-parity.mjs
node scripts/build-b2b-guide.mjs</code></pre><p><a href="downloads/b2b-core-0.2.0.tgz">Télécharger le paquet Core testé</a> · <a href="downloads/SHA256SUMS.txt">SHA256</a> · <a href="coverage.json">Matrice avec preuves JSON</a> · <a href="native-capabilities.json">Inventaire source JSON</a> · <a href="chapters.json">Guide lisible par un LLM</a> · <a href="native-guide-index.json">76 pages du guide officiel vérifiées</a></p></details></section>${guide.chapters.map(chapter).join("")}<section id="api" class="chapter"><div class="eyebrow">RÉFÉRENCE EXHAUSTIVE</div><h2>Chaque opération, son usage B2B et ses preuves</h2><p>Les API d’administration communes continuent de fonctionner sur les ressources natives. Les routes Store Company imposent l’entreprise et son appartenance active. Les API natives personnelles restent distinctes. Les détails de chaque appel sont dans le JSON téléchargeable.</p><div class="filters"><label>Rechercher une route<input type="search" id="api-search" placeholder="Ex. draft-orders, returns, price-lists…"></label><label>Surface<select id="api-scope"><option value="">Admin et Store</option><option value="admin">Admin</option><option value="store">Store</option></select></label><label>Vérification<select id="api-proof"><option value="">Tous les états</option><option value="HTTP_POSITIVE">HTTP 2xx observé</option><option value="UNVERIFIED">À qualifier</option><option value="OUT_OF_SCOPE">Hors périmètre du Core</option></select></label></div><p id="api-count" role="status">${inventory.operations.length} opérations</p><div class="table-wrap"><table><thead><tr><th>Méthode</th><th>API native</th><th>En B2B</th><th>Vérification</th></tr></thead><tbody>${inventory.operations.map(operationRow).join("")}</tbody></table></div><details><summary>Routes supplémentaires fournies par Core (${inventory.b2bAdditions.length})</summary>${inventory.b2bAdditions.map((x) => `<div class="endpoint"><code>${esc(x.method)} ${esc(x.path)}</code>${status(x)}</div>`).join("")}</details></section><footer>Guide généré le ${new Date().toISOString()} · Sources Medusa 2.22.5 · Données de démonstration uniquement.</footer></main><script src="assets/guide.js"></script></body></html>`;
fs.writeFileSync(out + "/reference-api.html", html);
console.log(JSON.stringify(coverage.counts, null, 2));

await import("./build-b2b-hybrid-guide.mjs");
await import("./build-b2b-licensing-guide.mjs");
await import("./build-b2b-article.mjs");
await import("./build-b2b-starters.mjs");

await import("./build-b2b-starters-live.mjs");

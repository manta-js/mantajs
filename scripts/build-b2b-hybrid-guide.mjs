import fs from "node:fs";
const dir = "docs/b2b-guide",
  out = dir + "/site";
const guide = JSON.parse(fs.readFileSync(dir + "/hybrid-guide.json", "utf8"));
const escape = (value) =>
  String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
const sections = guide.chapters
  .map(
    (c, i) =>
      `<article class="chapter" id="${escape(c.id)}"><div class="eyebrow">${String(i + 1).padStart(2, "0")} / GUIDE B2C + B2B</div><h2>${escape(c.title)}</h2><p class="lead">${escape(c.summary)}</p><ol>${c.steps.map((s) => `<li>${escape(s)}</li>`).join("")}</ol><div class="reuse"><strong>Ce que l’on réutilise</strong><p>${escape(c.nativeReuse)}</p></div>${c.screenshots.map((s) => `<figure><a href="assets/screenshots/${escape(s.file)}" target="_blank"><img src="assets/screenshots/${escape(s.file)}" loading="lazy" alt="${escape(s.caption)}"></a><figcaption>${escape(s.caption)} · capture réelle de la démonstration.</figcaption></figure>`).join("")}${c.api.length ? `<details><summary>API de ce parcours · ${c.api.length} exemples</summary>${c.api.map((a) => `<div class="endpoint"><code>${escape(a.method)} ${escape(a.path)}</code><p>${escape(a.description)}</p>${a.body ? `<pre><code>${escape(JSON.stringify(a.body, null, 2))}</code></pre>` : ""}</div>`).join("")}</details>` : ""}<div class="notes">${c.notes.map((n) => `<p>${escape(n)}</p>`).join("")}</div><a href="#sommaire" class="back">Revenir au sommaire ↑</a></article>`,
  )
  .join("");
const html = `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>${escape(guide.title)}</title><link rel="stylesheet" href="assets/guide.css"></head><body><a class="skip" href="#contenu">Aller au contenu</a><aside><a class="brand" href="#sommaire"><span class="mark">M</span><span>Manta Core<small>GUIDE B2C + B2B</small></span></a><nav aria-label="Chapitres hybrides">${guide.chapters.map((c, i) => `<a href="#${escape(c.id)}"><span>${String(i + 1).padStart(2, "0")}</span>${escape(c.title)}</a>`).join("")}<a href="index.html">Guide B2B principal ↗</a><a href="reference-api.html#api">Matrice de toutes les API ↗</a></nav><div class="sidebar-foot">${escape(guide.version)}</div></aside><main id="contenu"><header><span>GUIDE D’UTILISATION / BOUTIQUE HYBRIDE</span><a href="index.html">Revenir au guide B2B ↗</a></header><section class="intro" id="sommaire"><div class="eyebrow">DEUX TYPES D’ACHAT, UNE INSTALLATION</div><h1>Vendre aux particuliers et aux entreprises.</h1><p class="lead">Configurer le catalogue, les tarifs, les promotions, les paniers et le suivi des commandes pour faire coexister B2C et B2B dans Medusa.</p><p>Ce guide prolonge le parcours B2B. Il explique les choix du marchand et les raccords du storefront, avec les mêmes produits et moteurs natifs.</p><div class="actions"><a class="button" href="#organisation">Configurer ma boutique hybride</a><a href="hybrid-guide.json">Lire les données du guide</a></div></section>${sections}<footer>Source : Medusa 2.22.5 et Core 0.2.0. <a href="reference-api.html#preuves">Consulter les preuves et limites de qualification</a>.</footer></main></body></html>`;
fs.mkdirSync(out, { recursive: true });
fs.writeFileSync(out + "/hybride.html", html);
fs.copyFileSync(dir + "/hybrid-guide.json", out + "/hybrid-guide.json");
console.log("Hybrid guide: " + guide.chapters.length + " practical chapters");

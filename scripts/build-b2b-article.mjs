import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import assert from "node:assert/strict";

const root = fileURLToPath(new URL("../", import.meta.url));
const dir = path.join(root, "docs/b2b-guide");
const source = fs.readFileSync(path.join(dir, "article.md"), "utf8");
const rendered = spawnSync(
  "python",
  [path.join(root, "scripts/render-b2b-article.py")],
  {
    input: source,
    encoding: "utf8",
    maxBuffer: 5 * 1024 * 1024,
  },
);
assert.equal(
  rendered.status,
  0,
  rendered.stderr || "Markdown rendering failed",
);
const { html, headings } = JSON.parse(rendered.stdout);
const escape = (value) =>
  String(value)
    .replaceAll("&", "&amp;")
    .replaceAll('"', "&quot;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
const toc = headings
  .map((h) => `<a href="#${escape(h.id)}">${escape(h.title)}</a>`)
  .join("");
const output = `<!doctype html>
<html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><meta name="description" content="Vous connaissez Medusa en B2C. Apprenez à gérer des entreprises, leurs employés, leurs tarifs et leurs achats avec Manta Core."><title>Passer de Medusa B2C à une boutique B2B · Le guide</title><link rel="stylesheet" href="assets/guide.css"><link rel="stylesheet" href="assets/article.css"></head>
<body class="reading-guide"><a class="skip" href="#contenu">Aller au contenu</a>
<aside><a class="brand" href="index.html"><span class="mark">M</span><span>Manta Core<small>COMPRENDRE ET UTILISER</small></span></a><nav aria-label="Dans cet article">${toc}</nav><div class="sidebar-foot">Medusa 2.22.5 · Core 0.2.0<br><a href="article.md">Lire le Markdown</a></div></aside>
<main id="contenu"><header id="sommaire"><span>LE GUIDE · MEDUSA POUR LES ENTREPRISES</span><a href="reference-api.html#api">Référence des API ↗</a></header>
<details class="mobile-toc"><summary>Dans cet article</summary><nav aria-label="Sommaire mobile">${toc}</nav></details>
<article class="article-body">${html}</article>
<section class="reading-resources" id="api"><h2>Pour poursuivre</h2><p><a href="reference-api.html#api">Chercher une opération dans la référence API</a> · <a href="hybride.html">Approfondir la coexistence B2C + B2B</a> · <a href="article.md">Télécharger cet article en Markdown</a></p><p id="preuves">Les données de couverture et les anciennes fiches par fonctionnalité restent consultables dans la référence. Cet article décrit le fonctionnement actuel du plugin, avec RBAC et Loyalty hors périmètre.</p></section>
<footer>Documentation Manta Core · <a href="downloads/b2b-core-0.2.0.tgz">Paquet du plugin</a> · <a href="downloads/SHA256SUMS.txt">Empreinte SHA256</a></footer></main></body></html>`;
fs.writeFileSync(path.join(dir, "site/index.html"), output);
fs.copyFileSync(
  path.join(dir, "article.md"),
  path.join(dir, "site/article.md"),
);
console.log(`Pedagogical article: ${headings.length} sections`);

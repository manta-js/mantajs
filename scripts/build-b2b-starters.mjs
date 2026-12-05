import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import assert from "node:assert/strict";

const root = fileURLToPath(new URL("../", import.meta.url));
const site = path.join(root, "docs/b2b-guide/site");
const source = fs.readFileSync(
  path.join(root, "docs/b2b-core/starters.md"),
  "utf8",
);
const rendered = spawnSync(
  "python",
  [path.join(root, "scripts/render-b2b-article.py")],
  {
    input: source,
    encoding: "utf8",
    maxBuffer: 5 * 1024 * 1024,
  },
);
assert.equal(rendered.status, 0, rendered.stderr);
const { html, headings } = JSON.parse(rendered.stdout);
const article = html
  .replace(/<table>/g, '<div class="table-wrap"><table>')
  .replace(/<\/table>/g, "</table></div>");
const toc = headings
  .map(({ id, title }) => `<a href="#${id}">${title}</a>`)
  .join("");
const template = fs.readFileSync(path.join(site, "index.html"), "utf8");
const output = template
  .replace(
    /<title>.*?<\/title>/,
    "<title>Manta Core et quatre starters · Contrat cible</title>",
  )
  .replace(
    /<meta name="description" content="[^"]*">/,
    '<meta name="description" content="Périmètre cible de Manta Core, quatre starters et leurs critères de qualification.">',
  )
  .replace(
    /<nav aria-label="Dans cet article">.*?<\/nav>/s,
    `<nav aria-label="Dans cet article">${toc}</nav>`,
  )
  .replace(
    /<nav aria-label="Sommaire mobile">.*?<\/nav>/s,
    `<nav aria-label="Sommaire mobile">${toc}</nav>`,
  )
  .replace(
    /<article class="article-body">.*?<\/article>/s,
    () => `<article class="article-body">${article}</article>`,
  )
  .replace(
    "LE GUIDE · MEDUSA POUR LES ENTREPRISES",
    "CONTRAT CIBLE · QUATRE STARTERS À CONSTRUIRE",
  )
  .replaceAll('href="article.md"', 'href="starters.md"');
fs.writeFileSync(path.join(site, "starters.html"), output);
fs.writeFileSync(path.join(site, "starters.md"), source);
console.log(`Starter contract: ${headings.length} sections`);

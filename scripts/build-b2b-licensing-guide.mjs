import fs from "node:fs";
const dir = "docs/b2b-guide",
  escape = (s) =>
    String(s)
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;");
const inline = (s) =>
  escape(s)
    .replace(
      /\[([^\]]+)\]\((https:\/\/[^)]+)\)/g,
      '<a href="$2" target="_blank" rel="noreferrer">$1</a>',
    )
    .replace(/`([^`]+)`/g, "<code>$1</code>")
    .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
let html = "",
  fenced = false,
  paragraph = [];
const flush = () => {
  if (paragraph.length) {
    html += "<p>" + inline(paragraph.join(" ")) + "</p>";
    paragraph = [];
  }
};
for (const line of fs
  .readFileSync(dir + "/licences-loyalty.md", "utf8")
  .split("\n")) {
  if (line.startsWith("```")) {
    flush();
    html += fenced ? "</code></pre>" : "<pre><code>";
    fenced = !fenced;
    continue;
  }
  if (fenced) {
    html += escape(line) + "\n";
    continue;
  }
  if (line.startsWith("# ")) {
    flush();
    continue;
  }
  if (line.startsWith("## ")) {
    flush();
    html += "<h2>" + inline(line.slice(3)) + "</h2>";
    continue;
  }
  if (!line.trim()) {
    flush();
    continue;
  }
  paragraph.push(line);
}
flush();
fs.writeFileSync(
  dir + "/site/licences-loyalty.html",
  `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>Comprendre RBAC et Loyalty · Manta Core</title><link rel="stylesheet" href="assets/guide.css"></head><body><aside><a class="brand" href="index.html"><span class="mark">M</span><span>Manta Core<small>INSTALLATION ET PRÉREQUIS</small></span></a><nav><a href="index.html">Guide B2B</a><a href="hybride.html">Guide B2C + B2B</a><a href="reference-api.html#api">Toutes les API</a></nav></aside><main><header><span>COMPRENDRE LES MODULES OPTIONNELS</span><a href="index.html">Revenir au guide ↗</a></header><section class="intro"><h1>RBAC et Loyalty : ce qui fonctionne en local.</h1><p class="lead">Des fonctions différentes, avec des prérequis différents.</p></section><article class="chapter">${html}</article><footer>Référence : Medusa 2.22.5. L’état de qualification figure dans la matrice du guide.</footer></main></body></html>`,
);

import fs from "node:fs/promises";
import path from "node:path";
import http from "node:http";
import { home, ports } from "./config.mjs";
import { json, readJson, escapeHtml as e } from "./engine.mjs";
export async function report(run) {
  await json(path.join(home, "runs", run.id, "report.json"), run);
  await json(path.join(home, "latest.json"), run);
  const base = "/runs/" + run.id + "/";
  const html = `<!doctype html><html lang="fr"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Laboratoire B2B — ${e(run.status)}</title><style>body{font-family:system-ui;background:#f6f7f4;color:#172b23;max-width:1100px;margin:auto;padding:24px;line-height:1.6}h1{font-size:30px}h2{font-size:24px}a{color:#215e42}table{border-collapse:collapse;width:100%;background:white}th,td{text-align:left;padding:12px;border:1px solid #d5ddd6}pre{white-space:pre-wrap;overflow-wrap:anywhere;background:white;padding:16px}.scroll{overflow:auto}img{max-width:100%;border:1px solid #ddd}.passed{color:#176e35}.failed{color:#a62020}.running{color:#7b5800}small{overflow-wrap:anywhere}</style><h1>Laboratoire B2B local</h1><p class="${e(run.status)}"><b>${e(run.status === "passed" ? "Validation réussie" : run.status === "failed" ? "Validation échouée" : "Validation en cours")}</b> — ${e(run.id)}</p><p>Début : ${e(run.started)} · Fin : ${e(run.finished || "en cours")} · Medusa 2.22.5</p><small>Empreinte des sources : ${e(run.fingerprint)}</small><h2>Étapes</h2><div class="scroll"><table><tr><th>Étape</th><th>Résultat</th><th>Durée</th></tr>${run.stages.map((s) => `<tr><td>${e(s.name)}</td><td>${e(s.status)}</td><td>${s.seconds ?? "—"} s</td></tr>`).join("")}</table></div><h2>Boutiques</h2><div class="scroll"><table><tr><th>Recette</th><th>État</th><th>API</th><th>Navigateur</th><th>Preuves</th></tr>${run.profiles.map((p) => `<tr><td>${e(p.id)}</td><td class="${e(p.status)}">${e(p.status)}</td><td>${p.http ?? "—"}</td><td>${p.browser ?? "—"}</td><td>${p.status === "passed" ? `<a href="${base}proofs/${p.id}.json">API JSON</a> · <a href="${base}proofs/${p.id}-1440.png">Ordinateur</a> · <a href="${base}proofs/${p.id}-390.png">Mobile</a>` : "—"}</td></tr>`).join("")}</table></div>${run.error ? `<h2>Erreur</h2><pre>${e(run.error)}</pre>` : ""}<h2>Versions des plugins testés</h2><pre>${e(JSON.stringify(run.packages || [], null, 2))}</pre><h2>Migrations de mise à jour</h2><pre>${e(JSON.stringify(run.upgrade || { status: "pending" }, null, 2))}</pre><h2>Couverture</h2><p>Les cinq recettes couvrent Core et, pour le fournisseur, Bank Transfer, Company Payment Options et Quote Management. Weight Shipping et Consignment ne sont pas intégrés à ces cinq compositions : leur compatibilité n’est pas certifiée par ce rapport. Paiement manuel et données synthétiques.</p><p>${e(run.cleanup || "Nettoyage en attente")}</p><h2>Journaux</h2><ul>${(run.logs || []).map((f) => `<li><a href="${base}logs/${encodeURIComponent(f)}">${e(f)}</a></li>`).join("")}</ul><p><a href="${base}report.json">Rapport JSON complet</a></p></html>`;
  await fs.writeFile(path.join(home, "runs", run.id, "report.html"), html);
  if (run.status === "passed")
    await json(path.join(home, "last-success.json"), run);
}
export function serve() {
  const server = http.createServer(async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (req.method !== "GET") {
      res.writeHead(405);
      return res.end();
    }
    const url = new URL(req.url, "http://local");
    let relative;
    if (url.pathname === "/") {
      const latest = await readJson(path.join(home, "latest.json"));
      if (!latest) {
        res.setHeader("Content-Type", "text/html; charset=utf-8");
        return res.end(
          "<h1>Laboratoire B2B</h1><p>Aucune campagne. Exécutez npm run lab -- run.</p>",
        );
      }
      relative = `runs/${latest.id}/report.html`;
    } else relative = decodeURIComponent(url.pathname).slice(1);
    if (
      !/^runs\/[a-zA-Z0-9_-]+\/(report\.(html|json)|(logs|proofs)\/[a-zA-Z0-9_.-]+\.(log|json|png))$/.test(
        relative,
      )
    ) {
      res.writeHead(404);
      return res.end();
    }
    try {
      const file = path.join(home, relative);
      const data = await fs.readFile(file);
      res.setHeader(
        "Content-Type",
        file.endsWith(".html")
          ? "text/html; charset=utf-8"
          : file.endsWith(".png")
            ? "image/png"
            : file.endsWith(".json")
              ? "application/json"
              : "text/plain; charset=utf-8",
      );
      res.end(data);
    } catch {
      res.writeHead(404);
      res.end("Preuve indisponible");
    }
  });
  server.listen(ports.report, "127.0.0.1", () =>
    console.log(`Rapports : http://127.0.0.1:${ports.report}`),
  );
  return server;
}

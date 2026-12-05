import http from "node:http";
import fs from "node:fs/promises";
import path from "node:path";
import { timingSafeEqual } from "node:crypto";
const root = process.cwd();
const state = JSON.parse(
  await fs.readFile("artifacts/b2b-core-v2/preview-state.json", "utf8"),
);
const profiles = JSON.parse(
  await fs.readFile("starters/profiles.json", "utf8"),
);
const expected = Buffer.from(
  "Basic " +
    Buffer.from(state.username + ":" + state.password).toString("base64"),
);
function same(a, b) {
  return a.length === b.length && timingSafeEqual(a, b);
}
const types = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript",
  ".css": "text/css",
  ".png": "image/png",
  ".md": "text/markdown; charset=utf-8",
  ".json": "application/json",
  ".gz": "application/gzip",
  ".tgz": "application/gzip",
};
http
  .createServer(async (req, res) => {
    res.setHeader("Cache-Control", "private, no-store");
    res.setHeader("X-Robots-Tag", "noindex, nofollow");
    const auth = same(Buffer.from(req.headers.authorization || ""), expected);
    const cookie = Buffer.from(state.password).toString("base64url");
    const hasCookie = (req.headers.cookie || "")
      .split("; ")
      .includes("starter_preview=" + cookie);
    if (!auth && !hasCookie) {
      res.writeHead(401, { "WWW-Authenticate": 'Basic realm="B2B starters"' });
      return res.end("Sign in to the synthetic B2B starters");
    }
    if (auth)
      res.setHeader(
        "Set-Cookie",
        "starter_preview=" +
          cookie +
          "; HttpOnly; SameSite=Lax; Path=/; Max-Age=43200",
      );
    const url = new URL(req.url, "http://local");
    if (url.pathname === "/") {
      res.writeHead(302, { Location: "/guide/starters-live.html" });
      return res.end();
    }
    const match = url.pathname.match(/^\/starters\/([a-z-]+)(\/.*)?$/);
    let file;
    if (match) {
      const i = profiles.findIndex((p) => p.id === match[1]);
      if (i < 0) {
        res.writeHead(404);
        return res.end("Starter inconnu");
      }
      const prefix = "/starters/" + match[1] + "/";
      if (!match[2]) {
        res.writeHead(302, { Location: prefix });
        return res.end();
      }
      const rel = url.pathname.slice(prefix.length);
      if (rel === "api" || rel.startsWith("api/")) {
        const headers = { ...req.headers, host: "127.0.0.1:" + (9201 + i) };
        if (!headers.authorization?.startsWith("Bearer "))
          delete headers.authorization;
        const upstream = http.request(
          {
            hostname: "127.0.0.1",
            port: 9201 + i,
            path: "/" + rel.slice(4) + url.search,
            method: req.method,
            headers,
          },
          (r) => {
            res.writeHead(r.statusCode || 502, r.headers);
            r.pipe(res);
          },
        );
        upstream.on("error", () => {
          res.writeHead(503);
          res.end("Starter backend unavailable");
        });
        req.pipe(upstream);
        return;
      }
      const staticRoot = path.join(
        root,
        "artifacts/starters",
        match[1],
        "storefront/dist",
      );
      file = path.resolve(staticRoot, decodeURIComponent(rel || "index.html"));
      if (!file.startsWith(staticRoot + path.sep)) {
        res.writeHead(404);
        return res.end();
      }
    } else if (url.pathname.startsWith("/guide/")) {
      const staticRoot = path.join(root, "docs/b2b-guide/site");
      file = path.resolve(
        staticRoot,
        decodeURIComponent(url.pathname.slice(7) || "index.html"),
      );
      if (!file.startsWith(staticRoot + path.sep)) {
        res.writeHead(404);
        return res.end();
      }
    } else {
      res.writeHead(404);
      return res.end("Page inconnue");
    }
    try {
      const data = await fs.readFile(file);
      res.setHeader(
        "Content-Type",
        types[path.extname(file)] || "application/octet-stream",
      );
      res.end(data);
    } catch {
      res.writeHead(404);
      res.end("Page inconnue");
    }
  })
  .listen(8202, "127.0.0.1", () =>
    console.log("Synthetic starter gateway ready on 8202"),
  );

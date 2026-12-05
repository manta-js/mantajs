import http from "node:http";
import { readFile, stat } from "node:fs/promises";
import { resolve, extname, sep } from "node:path";
import { timingSafeEqual } from "node:crypto";

const root = resolve("apps/demo-storefront/dist");
const guideRoot = resolve("docs/b2b-guide/site");
const backend = new URL(
  process.env.DEMO_BACKEND_URL || "http://127.0.0.1:9102",
);
const password = process.env.DEMO_PREVIEW_PASSWORD;
if (!password)
  throw new Error(
    "DEMO_PREVIEW_PASSWORD is required for the externally accessible demo",
  );
const expected = Buffer.from(
  `Basic ${Buffer.from(`demo:${password}`).toString("base64")}`,
);
const types = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript",
  ".css": "text/css",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".json": "application/json; charset=utf-8",
  ".woff2": "font/woff2",
};
const server = http.createServer(async (req, res) => {
  res.setHeader("X-Robots-Tag", "noindex, nofollow");
  const supplied = Buffer.from(req.headers.authorization || "");
  const bearer = req.headers.authorization?.startsWith("Bearer ");
  // The gateway cookie lets native Admin use its own Authorization header after the preview login.
  const cookie = req.headers.cookie
    ?.split("; ")
    .find((v) => v.startsWith("b2b_preview="))
    ?.slice(12);
  const authorized =
    supplied.length === expected.length && timingSafeEqual(supplied, expected);
  const cookieValue = Buffer.from(password).toString("base64url");
  const cookieBuffer = Buffer.from(cookie || "");
  const expectedCookie = Buffer.from(cookieValue);
  const hasCookie =
    cookieBuffer.length === expectedCookie.length &&
    timingSafeEqual(cookieBuffer, expectedCookie);
  if (!authorized && !hasCookie) {
    res.writeHead(401, {
      "WWW-Authenticate": 'Basic realm="Manta Core demo"',
      "Cache-Control": "no-store",
    });
    return res.end("Sign in to the Manta Core demonstration.");
  }
  if (authorized)
    res.setHeader(
      "Set-Cookie",
      `b2b_preview=${cookieValue}; HttpOnly; SameSite=Lax; Path=/; ${req.headers["x-forwarded-proto"] === "https" ? "Secure; " : ""}Max-Age=43200`,
    );
  const url = new URL(req.url || "/", "http://demo.local");
  if (
    /^\/(api(?:\/|$)|app(?:\/|$)|admin(?:\/|$)|auth(?:\/|$)|store(?:\/|$)|demo(?:\/|$)|health(?:\/|$))/.test(
      url.pathname,
    )
  ) {
    const headers = { ...req.headers, host: backend.host };
    if (!bearer) delete headers.authorization;
    const target = new URL(backend);
    target.pathname = url.pathname.startsWith("/api/")
      ? url.pathname.slice(4)
      : url.pathname;
    target.search = url.search;
    const upstream = http.request(
      target,
      { method: req.method, headers },
      (incoming) => {
        res.writeHead(incoming.statusCode || 502, incoming.headers);
        incoming.pipe(res);
      },
    );
    upstream.on("error", () => {
      res.writeHead(502);
      res.end("The demonstration backend is restarting.");
    });
    req.pipe(upstream);
    return;
  }
  try {
    const pathname = decodeURIComponent(url.pathname);
    if (pathname === "/guide") {
      res.writeHead(302, { Location: "/guide/" });
      return res.end();
    }
    const isGuide = pathname.startsWith("/guide/");
    const staticRoot = isGuide ? guideRoot : root;
    const relative = isGuide
      ? pathname.slice(7) || "index.html"
      : pathname === "/"
        ? "index.html"
        : `.${pathname}`;
    const file = resolve(staticRoot, relative);
    if (file !== staticRoot && !file.startsWith(staticRoot + sep)) {
      res.writeHead(404);
      return res.end("Not found");
    }
    if (!(await stat(file)).isFile()) throw new Error("not found");
    res.writeHead(200, {
      "Content-Type": types[extname(file)] || "application/octet-stream",
      "Cache-Control": "no-store",
    });
    res.end(await readFile(file));
  } catch {
    res.writeHead(404);
    res.end("Page not found");
  }
});
server.listen(Number(process.env.DEMO_PREVIEW_PORT || 8201), "127.0.0.1", () =>
  console.log("Manta Core preview gateway ready"),
);

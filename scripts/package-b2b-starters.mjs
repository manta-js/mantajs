import fs from "node:fs/promises";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
const root = process.cwd();
const states = JSON.parse(
  await fs.readFile("artifacts/starters/runtimes.json", "utf8"),
);
const download = path.resolve("docs/b2b-guide/site/downloads");
await fs.mkdir(download, { recursive: true });
const manifest = [];
for (const s of states) {
  const profile = JSON.parse(
    await fs.readFile(path.join(s.dir, "starter.json"), "utf8"),
  );
  await fs.cp("starters/shared/backend/src", path.join(s.dir, "src"), {
    recursive: true,
  });
  await fs.copyFile("starters/shared/test.mjs", path.join(s.dir, "test.mjs"));
  for (const dir of [
    "core",
    ...(profile.quotes
      ? [
          "bank-transfer",
          "b2b-company-payment-options",
          "quotation",
          "sales-proposals",
        ]
      : []),
  ]) {
    const r = spawnSync(
      "npm",
      [
        "pack",
        "--ignore-scripts",
        "--json",
        "--pack-destination",
        path.join(s.dir, "vendor"),
      ],
      { cwd: path.join(root, "packages", dir), encoding: "utf8" },
    );
    if (r.status) throw Error(r.stderr);
  }
  const name = "b2b-starter-" + s.id + ".tar.gz";
  const r = spawnSync(
    "tar",
    [
      "-czf",
      path.join(download, name),
      "--exclude=node_modules",
      "--exclude=.env",
      "--exclude=.demo.json",
      "--exclude=.medusa",
      "--exclude=dist",
      "-C",
      s.dir,
      ".",
    ],
    { encoding: "utf8" },
  );
  if (r.status) throw Error(r.stderr);
  const data = await fs.readFile(path.join(download, name));
  manifest.push({
    id: s.id,
    filename: name,
    sha256: createHash("sha256").update(data).digest("hex"),
    bytes: data.length,
  });
  console.log("PACKED", s.id, data.length);
}
await fs.writeFile(
  path.join(download, "starters-manifest.json"),
  JSON.stringify(manifest, null, 2),
);
await fs.writeFile(
  path.join(download, "STARTERS-SHA256SUMS.txt"),
  manifest.map((m) => m.sha256 + "  " + m.filename).join("\n") + "\n",
);

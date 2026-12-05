import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import {
  access,
  cp,
  mkdir,
  readFile,
  rename,
  writeFile,
} from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const root = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
);
export const consumer = path.resolve(
  process.env.B2B_PACKED_CONSUMER_DIR || path.join(root, "artifacts/consumer"),
);
export const packages = [
  ["@mantajs/core", "core"],
  ["@b2b/bank-transfer", "bank-transfer"],
  ["@b2b/weight-shipping", "weight-shipping"],
  ["@b2b/company-payment-options", "b2b-company-payment-options"],
];

async function command(args, cwd, executable = "npm") {
  const child = spawn(executable, args, {
    cwd,
    env: { ...process.env, MEDUSA_DISABLE_TELEMETRY: "true" },
    stdio: ["ignore", "pipe", "pipe"],
  });
  let output = "",
    diagnostics = "";
  child.stdout.on("data", (data) => {
    output += data;
  });
  child.stderr.on("data", (data) => {
    diagnostics += data;
  });
  const code = await new Promise((resolve, reject) => {
    child.once("error", reject);
    child.once("exit", resolve);
  });
  assert.equal(
    code,
    0,
    `${path.basename(executable)} ${args[0]} failed: ${(output + diagnostics).slice(-1500)}`,
  );
  return output;
}

export async function prepareConsumer() {
  const packed = path.join(root, "artifacts/consumer-packs");
  await mkdir(packed, { recursive: true });
  await mkdir(consumer, { recursive: true });
  const dependencies = {
    "@medusajs/cli": "2.22.5",
    "@medusajs/draft-order": "2.22.5",
    "@medusajs/framework": "2.22.5",
    "@medusajs/medusa": "2.22.5",
  };
  for (const [name, directory] of packages) {
    const source = path.join(root, "packages", directory);
    await access(path.join(source, ".medusa/server/src"));
    const result = JSON.parse(
      await command(
        ["pack", "--json", "--ignore-scripts", "--pack-destination", packed],
        source,
      ),
    );
    assert.equal(result.length, 1);
    assert.ok(
      result[0].files.some((file) =>
        file.path.startsWith(".medusa/server/src/"),
      ),
      `${name} must ship its compiled plugin`,
    );
    const produced = path.join(packed, result[0].filename);
    const digest = createHash("sha256")
      .update(await readFile(produced))
      .digest("hex")
      .slice(0, 16);
    const tarball = path.join(packed, `${directory}-${digest}.tgz`);
    await rename(produced, tarball);
    dependencies[name] = `file:${path.relative(consumer, tarball)}`;
  }
  await writeFile(
    path.join(consumer, "package.json"),
    JSON.stringify(
      {
        name: "b2b-packed-consumer",
        private: true,
        version: "0.0.0",
        dependencies,
      },
      null,
      2,
    ) + "\n",
  );
  const install = await command(
    [
      "install",
      "--workspaces=false",
      "--no-audit",
      "--no-fund",
      "--ignore-scripts",
    ],
    consumer,
  );
  await writeFile(path.join(consumer, "install.log"), install);
  for (const provider of ["demo-tax", "demo-payment"])
    await cp(
      path.join(
        root,
        "apps/demo-backend/.medusa/server/src/providers",
        provider,
      ),
      path.join(consumer, "providers", provider),
      { recursive: true },
    );
  await cp(
    path.join(root, "apps/demo-backend/.demo.json"),
    path.join(consumer, ".demo.json"),
  );
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  await prepareConsumer();
  console.log(
    "Prepared independent consumer from five local plugin tarballs; no package published.",
  );
}

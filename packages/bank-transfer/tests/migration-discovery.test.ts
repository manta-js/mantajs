import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readdirSync } from "node:fs";
import { createRequire } from "node:module";
import { basename, dirname, extname, join, resolve } from "node:path";
import { Migration } from "@medusajs/framework/mikro-orm/migrations";
import BankTransferModule, { BANK_TRANSFER } from "../src/modules/bank-transfer";
import BankTransferService from "../src/modules/bank-transfer/service";
import * as bankModels from "../src/modules/bank-transfer/models";

const nativeRequire = createRequire(__filename);
const moduleDir = dirname(nativeRequire.resolve("../src/modules/bank-transfer"));
const packagesDir = resolve(__dirname, "../..");
const tables = [
  "bank_transfer_setting",
  "bank_transfer_proof",
  "bank_transfer_submission",
  "bank_transfer_receipt",
  "bank_transfer_intent",
];

// Native Medusa 2.22.5 model loader used by joiner-config-builder for module models.
const { loadModels } = nativeRequire(
  join(
    dirname(nativeRequire.resolve("@medusajs/utils")),
    "modules-sdk/loaders/load-models.js",
  ),
) as { loadModels: (basePath: string) => unknown[] };

type MigrationClass = new (driver: never, config: never) => Migration;

// Mirrors the native mikro-orm glob (!(*.d).{js,ts,cjs}) and CustomDBMigrator.resolve.
function ledgerMigrations(dir: string) {
  return readdirSync(dir)
    .filter((file) => /\.(c?js|ts)$/.test(file) && !/\.d\.ts$/.test(file))
    .sort()
    .map((file) => {
      const exported = Object.values(nativeRequire(join(dir, file)))[0] as MigrationClass;
      return { name: basename(file, extname(file)), Class: exported };
    });
}

async function upQueries(Class: MigrationClass) {
  const migration = new Class({} as never, {} as never);
  await migration.up();
  return migration.getQueries().map(String).join("\n");
}

test("native loader discovers the five Bank Transfer models and service accessors", () => {
  const discovered = loadModels(join(moduleDir, "models"));
  assert.equal(discovered.length, 5);
  assert.deepEqual(new Set(discovered), new Set(Object.values(bankModels)));
  assert.equal(BANK_TRANSFER, "bank_transfer");
  assert.equal(BankTransferModule.service, BankTransferService);
  for (const name of ["Settings", "Proofs", "Submissions", "Receipts", "Intents"])
    assert.equal(typeof BankTransferService.prototype[`listBankTransfer${name}` as keyof BankTransferService], "function");
});

test("native migration path exposes Migration subclasses", () => {
  const migrations = ledgerMigrations(join(moduleDir, "migrations"));
  assert.deepEqual(
    migrations.map((migration) => migration.name),
    ["Migration20261028180000", "Migration20261028180002BankTransfer"],
  );
  for (const { Class } of migrations) assert.ok(Class.prototype instanceof Migration);
});

test("shared ledger with every suite module still leaves Bank Transfer tables pending", async () => {
  const executed = new Set<string>();
  for (const pkg of readdirSync(packagesDir)) {
    const modules = join(packagesDir, pkg, "src/modules");
    if (!existsSync(modules)) continue;
    for (const mod of readdirSync(modules)) {
      const dir = join(modules, mod, "migrations");
      if (mod === "bank-transfer" || !existsSync(dir)) continue;
      for (const { name } of ledgerMigrations(dir)) executed.add(name);
    }
  }
  assert.ok(executed.has("Migration20261028180000"), "historical Consignment collision is present");
  const pending = ledgerMigrations(join(moduleDir, "migrations")).filter(
    ({ name }) => !executed.has(name),
  );
  assert.deepEqual(pending.map(({ name }) => name), ["Migration20261028180002BankTransfer"]);
  const sql = (await Promise.all(pending.map(({ Class }) => upQueries(Class)))).join("\n");
  for (const table of tables) assert.match(sql, new RegExp(`create table if not exists ${table} `));
});

test("catch-up replays the historical setup and keeps rollback non-destructive", async () => {
  const [historical, catchUp] = ledgerMigrations(join(moduleDir, "migrations"));
  assert.equal(await upQueries(catchUp.Class), await upQueries(historical.Class));
  const migration = new catchUp.Class({} as never, {} as never);
  await migration.down();
  assert.deepEqual(migration.getQueries(), []);
});

import assert from "node:assert/strict";
import { readdirSync } from "node:fs";
import { resolve } from "node:path";
import { test } from "node:test";

test("Approvals migration names are unique in the shared MikroORM registry", () => {
  const migrations = (pkg: string) =>
    readdirSync(resolve(__dirname, "..", "..", pkg, "src/modules"), {
      recursive: true,
      encoding: "utf8",
    })
      .filter((file) => /\/migrations\/Migration\d+\.ts$/.test(file))
      .map((file) => file.split("/").pop()!);

  const names = new Set([
    ...migrations("core"),
    ...migrations("sales-proposals"),
  ]);
  const approvals = migrations("approvals");
  assert.ok(approvals.length && names.size);
  for (const migration of approvals) {
    assert.ok(!names.has(migration), `Duplicate migration name: ${migration}`);
    names.add(migration);
  }
});

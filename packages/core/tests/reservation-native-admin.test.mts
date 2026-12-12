import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import ts from "typescript";
import { readCommercePermissions } from "../build/generation/core-commerce-permissions.mts";

const core = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const dashboard = path.resolve(core, "../dashboard");
const generator = path.join(core, "build/generate.mts");
const ast = ts.createSourceFile(generator, readFileSync(generator, "utf8"), ts.ScriptTarget.Latest, true);
const entries: Record<string, string> = {};
function collect(node: ts.Node) {
  if (ts.isVariableDeclaration(node) && node.name.getText(ast) === "entries" && node.initializer && ts.isObjectLiteralExpression(node.initializer)) {
    for (const field of node.initializer.properties) if (ts.isPropertyAssignment(field) && ts.isStringLiteral(field.initializer)) entries[field.name.getText(ast)] = field.initializer.text;
  }
  ts.forEachChild(node, collect);
}
collect(ast);

test("standalone Reservation detail and nested forms inherit the exact native route permissions", () => {
  for (const name of ["reservationDetail", "reservationEdit", "reservationMetadata"]) assert.ok(entries[name], `${name} must be included in the standalone commerce bundle`);
  const selected = Object.fromEntries(["reservationDetail", "reservationEdit", "reservationMetadata"].map(name => [name, entries[name]]));
  // No Draft routes are requested here; an existing parsed source suffices for
  // the metadata reader without executing any UI or building the full plugin.
  const result = readCommercePermissions({ dashboardRoot: dashboard, draftSource: generator, entries: selected, draftScreens: {} });
  const detail = ["reservation_item:read", "inventory_item:read", "inventory_level:read", "stock_location:read"];
  assert.deepEqual(result.reservationDetail, { permissions: detail, requireAll: true });
  assert.deepEqual(result.reservationEdit, { permissions: [...detail, "reservation_item:update"], requireAll: true });
  assert.deepEqual(result.reservationMetadata, { permissions: [...detail, "reservation_item:update"], requireAll: true });
});

import test from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { nativeWorkflowIds } from "../packages/core/src/lib/native-workflow-ids.ts";
import { scanNativeWorkflows } from "../scripts/scan-native-workflows.mjs";

const repo = fileURLToPath(new URL("..", import.meta.url));
test("all installed native workflow registrations equal the Core HTTP boundary inventory", () => {
  const result = scanNativeWorkflows(repo);
  assert.ok(result.packages.length > 2, "scan must include the installed native graph, not only core-flows/medusa");
  assert.deepEqual(result.unresolvedCalls, [], "review nonliteral registration sites before qualifying this host version");
  assert.deepEqual([...nativeWorkflowIds].sort(), result.ids);
});

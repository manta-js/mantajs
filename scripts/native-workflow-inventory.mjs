import path from "node:path";
import { scanNativeWorkflows } from "./scan-native-workflows.mjs";

/** Compatibility entry point; the canonical scanner covers the installed native graph. */
export async function nativeWorkflowInventory(packageJson) {
  const result = scanNativeWorkflows(path.dirname(packageJson));
  if (result.unresolvedCalls.length)
    throw new Error("Native workflow inventory needs review: " + JSON.stringify(result.unresolvedCalls));
  return new Set(result.ids);
}

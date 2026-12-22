import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

test("built Core Admin consumes the same public Draft host module as optional plugins", async () => {
  for (const extension of ["mjs", "js"]) {
    const source = await readFile(new URL(`../.medusa/server/src/admin/index.${extension}`, import.meta.url), "utf8");
    assert.match(source, /(?:from\s*|require\(\s*)["']@mantajs\/core\/admin-draft-host["']/, `Core ${extension} must retain the shared public host import`);
    assert.doesNotMatch(source, /(?:var|const|let)\s+HostContext\s*=\s*createContext/, `Core ${extension} must not create a private host context`);
    assert.ok(!source.includes("// src/admin/commerce/native-draft-host.tsx"), "The footer action registry must remain shared as well");
  }
});

import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import {
  loadDocumentsPackage,
  type DocumentsPackageLoader,
} from "../../src/negotiation/lib/document-package";

function fixture() {
  const directory = mkdtempSync(path.join(tmpdir(), "manta-documents-resolution-"));
  const localRequire = createRequire(path.join(directory, "consumer.cjs"));
  const loader: DocumentsPackageLoader = {
    resolve: (specifier) => localRequire.resolve(specifier),
    paths: (specifier) => localRequire.resolve.paths(specifier),
    load: (specifier): unknown => localRequire(specifier),
  };
  function install(
    name: "@mantajs/documents" | "@b2b/documents",
    source: string,
    options: { entry?: boolean; workflows?: boolean; exports?: boolean } = {},
  ) {
    const target = path.join(directory, "node_modules", name);
    mkdirSync(target, { recursive: true });
    writeFileSync(
      path.join(target, "package.json"),
      JSON.stringify({
        name,
        ...(options.exports === false ? {} : { exports: { ".": "./index.cjs", "./workflows": "./workflows.cjs" } }),
      }),
    );
    if (options.entry !== false)
      writeFileSync(path.join(target, "index.cjs"), source);
    if (options.workflows !== false)
      writeFileSync(
        path.join(target, "workflows.cjs"),
        `module.exports = { package: ${JSON.stringify(name)}, workflow: true };`,
      );
  }
  return {
    loader,
    install,
    close: () => rmSync(directory, { recursive: true, force: true }),
  };
}

for (const subpath of ["", "/workflows"] as const) {
  test(`Documents prefers the modern package for ${subpath || "root"}`, () => {
    const f = fixture();
    try {
      f.install("@mantajs/documents", 'module.exports = { package: "@mantajs/documents" };');
      f.install("@b2b/documents", 'throw new Error("Legacy package must not load");');
      assert.deepEqual(loadDocumentsPackage(subpath, f.loader), {
        package: "@mantajs/documents",
        ...(subpath ? { workflow: true } : {}),
      });
    } finally {
      f.close();
    }
  });
  test(`Documents falls back when modern package is absent for ${subpath || "root"}`, () => {
    const f = fixture();
    try {
      f.install("@b2b/documents", 'module.exports = { package: "@b2b/documents" };');
      assert.deepEqual(loadDocumentsPackage(subpath, f.loader), {
        package: "@b2b/documents",
        ...(subpath ? { workflow: true } : {}),
      });
    } finally {
      f.close();
    }
  });
}

test("Documents reports missing packages when neither namespace is installed", () => {
  const f = fixture();
  try {
    assert.throws(
      () => loadDocumentsPackage("", f.loader),
      (error: unknown) =>
        error instanceof Error &&
        "code" in error &&
        error.code === "MODULE_NOT_FOUND" &&
        error.message.includes("Cannot find module '@b2b/documents'"),
    );
  } finally {
    f.close();
  }
});

for (const [label, source, expected] of [
  ["missing dependency", 'require("manta-deliberately-missing-document-dependency");', /Cannot find module 'manta-deliberately-missing-document-dependency'/],
  ["initialization failure", 'throw new Error("Modern Documents initialization failed");', /Modern Documents initialization failed/],
] as const) {
  test(`Documents propagates modern ${label} without loading legacy`, () => {
    const f = fixture();
    try {
      f.install("@mantajs/documents", source);
      f.install("@b2b/documents", 'module.exports = { package: "legacy" };');
      assert.throws(() => loadDocumentsPackage("", f.loader), expected);
    } finally {
      f.close();
    }
  });
}

for (const subpath of ["", "/workflows"] as const) {
  test(`Documents does not mask an installed modern package with a missing ${subpath || "entry"}`, () => {
    const f = fixture();
    try {
      f.install("@mantajs/documents", "module.exports = {};", {
        ...(subpath ? { workflows: false } : { entry: false }),
      });
      f.install("@b2b/documents", 'module.exports = { package: "legacy" };');
      assert.throws(
        () => loadDocumentsPackage(subpath, f.loader),
        (error: unknown) =>
          error instanceof Error &&
          "code" in error &&
          error.code === "MODULE_NOT_FOUND" &&
          error.message.includes(`@mantajs/documents/${subpath ? "workflows" : "index"}.cjs`),
      );
    } finally {
      f.close();
    }
  });
}


test("Documents does not mask an installed modern package missing its default entry", () => {
  const f = fixture();
  try {
    f.install("@mantajs/documents", "", { entry: false, exports: false });
    f.install("@b2b/documents", 'module.exports = { package: "legacy" };');
    assert.throws(
      () => loadDocumentsPackage("", f.loader),
      (error: unknown) =>
        error instanceof Error &&
        "code" in error &&
        error.code === "MODULE_NOT_FOUND" &&
        error.message.includes("@mantajs/documents"),
    );
  } finally {
    f.close();
  }
});

import { lstatSync } from "node:fs";
import path from "node:path";

/** Keep optional Documents loading at the action boundary, without leaking its types. */
export interface DocumentsPackageLoader {
  resolve(specifier: string): string;
  paths(specifier: string): readonly string[] | null;
  load(specifier: string): unknown;
}
const nodeLoader: DocumentsPackageLoader = {
  resolve: (specifier) => require.resolve(specifier),
  paths: (specifier) => require.resolve.paths(specifier),
  load: (specifier): unknown => require(specifier),
};
function isMissingModernPackage(error: unknown): boolean {
  return (
    error instanceof Error &&
    "code" in error &&
    error.code === "MODULE_NOT_FOUND" &&
    error.message.split("\n", 1)[0] ===
      "Cannot find module '@mantajs/documents'"
  );
}
function packageIsPresent(name: string, loader: DocumentsPackageLoader): boolean {
  return (loader.paths(name) ?? []).some((location) => {
    try {
      lstatSync(path.join(location, name));
      return true;
    } catch (error) {
      if (
        error && typeof error === "object" && "code" in error &&
        (error.code === "ENOENT" || error.code === "ENOTDIR")
      ) return false;
      throw error;
    }
  });
}
export function loadDocumentsPackage(
  subpath: "" | "/workflows" = "",
  loader: DocumentsPackageLoader = nodeLoader,
): unknown {
  let packageName = "@mantajs/documents";
  // Resolution does not execute the entry point. An installed package with a
  // broken entry/export must fail rather than silently selecting another engine.
  try {
    loader.resolve(packageName);
  } catch (error) {
    if (!isMissingModernPackage(error) || packageIsPresent(packageName, loader)) throw error;
    packageName = "@b2b/documents";
  }
  // Evaluate outside the fallback catch: dependency and initialization errors
  // belong to the selected package, including errors in its workflow subpath.
  return loader.load(packageName + subpath);
}

// Internal action boundary; unit tests replace this holder without installing the
// optional engine. HTTP inputs never select or configure the package loader.
export const documentsPackageLoader = { load: loadDocumentsPackage };

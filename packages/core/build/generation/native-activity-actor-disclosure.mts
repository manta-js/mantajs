import { createHash } from "node:crypto";

// Reviewed native Draft2.23.1 optional actor lookup. The event remains visible;
// only a forbidden actor identity is omitted. Authentication, native permissions
// and errors for the actual draft are unchanged.
export function adaptNativeActivityActorDisclosure(source: string) {
  const start = source.indexOf(
    "var ActivityItem = ({ item, isFirst = false }) => {",
  );
  const end = source.indexOf("function renderContent(content)", start);
  const reviewed =
    "f5295c20e017cbaa56dce27645d737d8d65f65cfcd86b27e022fb83a17f0ff3b";
  if (
    !source.startsWith("// Adapted from @medusajs/draft-order 2.23.1 (MIT),") ||
    start < 0 ||
    end <= start ||
    createHash("sha256").update(source.slice(start, end)).digest("hex") !==
      reviewed
  )
    throw Error(
      "Native optional actor source changed; review its disclosure adapter",
    );
  const section = source
    .slice(start, end)
    .replace(
      "if (isError) throw error;",
      "const actorLookupForbidden = isError && error?.status === 403;\n\tif (isError && !actorLookupForbidden) throw error;",
    )
    .replace("showUser &&", "showUser && !actorLookupForbidden &&");
  return source.slice(0, start) + section + source.slice(end);
}

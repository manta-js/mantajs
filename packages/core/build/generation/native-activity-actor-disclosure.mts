import { createHash } from "node:crypto";

// Guard the native actor disclosure policy against unreviewed upstream changes.
export function adaptNativeActivityActorDisclosure(source: string) {
  const start = source.indexOf(
    "var ActivityItem = ({ item, isFirst = false }) => {",
  );
  const end = source.indexOf("function renderContent(content)", start);
  const reviewed =
    "2b75643975bac0a243c5453ffaa7e030eb00bf4ddb7c61282a613f224337c205";
  if (
    !source.startsWith("// Adapted from @medusajs/draft-order 2.25.9 (MIT),") ||
    start < 0 ||
    end <= start ||
    createHash("sha256").update(source.slice(start, end)).digest("hex") !==
      reviewed
  )
    throw Error(
      "Native optional actor source changed; review its disclosure adapter",
    );
  // Medusa now checks user IDs and permissions, and hides failed actor lookups.
  return source;
}

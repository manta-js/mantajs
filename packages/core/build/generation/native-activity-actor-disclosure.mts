import { createHash } from "node:crypto";

// Guard the native actor disclosure policy against unreviewed upstream changes.
export function adaptNativeActivityActorDisclosure(source: string) {
  const start = source.indexOf(
    "var ActivityItem = ({ item, isFirst = false }) => {",
  );
  const end = source.indexOf("function renderContent(content)", start);
  const reviewed =
    "143ed8b445268ab1d44299c988b7d3a5d03733a54e412ff6af6099caddd468cb";
  if (
    !source.startsWith("// Adapted from @medusajs/draft-order 2.25.2 (MIT),") ||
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

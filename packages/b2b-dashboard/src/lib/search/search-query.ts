/**
 * The `entity` parameter the global search sends for an area, and whether the
 * area fetches at all. Pure, so the query contract is testable on its own.
 */

export type SearchEntityQuery = {
  /** `undefined` lets the server pick its default set. */
  entity: string[] | undefined
  /** The area searches entities on the server. */
  dynamic: boolean
}

export type SearchEntityQueryInput = {
  area: string
  space: "b2c" | "b2b"
  /** The entities registered in the dashboard search registry. */
  registered: string[]
  /** An app changed the registry from its defaults. */
  customized: boolean
}

export const searchEntityQuery = ({
  area,
  space,
  registered,
  customized,
}: SearchEntityQueryInput): SearchEntityQuery => {
  if (area === "all") {
    // The B2B space names every registered entity, so "all" covers exactly
    // what the dashboard renders and the Core route scopes each one. B2C keeps
    // the native rule: the server's defaults until the registry is customized.
    if (space === "b2b" || customized) {
      return { entity: registered.length ? registered : undefined, dynamic: registered.length > 0 }
    }

    return { entity: undefined, dynamic: true }
  }

  if (registered.includes(area)) {
    return { entity: [area], dynamic: true }
  }

  return { entity: undefined, dynamic: false }
}

import { createContext, PropsWithChildren, useCallback, useContext } from "react"

import { b2bSdk, DashboardSdk, sdk } from "../../lib/client"
import {
  CommerceSpace,
  scopeQueryKey,
  spaceOfRequestUrl,
  toSpacePath,
} from "../../lib/commerce-space/space"

export type CommerceSpaceValue = {
  space: CommerceSpace
  /** SDK whose requests reach the routes of the space. */
  sdk: DashboardSdk
  /** Cache key of a query in the space. */
  scope: <T extends readonly unknown[]>(key: T) => T
}

const SPACES: Record<CommerceSpace, CommerceSpaceValue> = {
  b2c: {
    space: "b2c",
    sdk,
    scope: (key) => scopeQueryKey("b2c", key),
  },
  b2b: {
    space: "b2b",
    sdk: b2bSdk,
    scope: (key) => scopeQueryKey("b2b", key),
  },
}

export const commerceSpace = (space: CommerceSpace) => SPACES[space]

/**
 * The space of a route loader, from the URL it loads. Loaders run outside
 * the React tree, so they cannot read the provider.
 */
export const commerceSpaceOfRequest = (request: Request) =>
  SPACES[spaceOfRequestUrl(request.url, __BASE__ || "/")]

const CommerceSpaceContext = createContext<CommerceSpaceValue>(SPACES.b2c)

/** Renders the native screens below it against the data of `space`. */
export const CommerceSpaceProvider = ({
  space,
  children,
}: PropsWithChildren<{ space: CommerceSpace }>) => (
  <CommerceSpaceContext.Provider value={SPACES[space]}>
    {children}
  </CommerceSpaceContext.Provider>
)

/** The space of the current screen; B2C outside of a B2B route. */
export const useCommerceSpace = () => useContext(CommerceSpaceContext)

/** Keeps an absolute link of a native screen inside the current space. */
export const useSpacePath = () => {
  const { space } = useCommerceSpace()
  return useCallback((to: string) => toSpacePath(space, to), [space])
}

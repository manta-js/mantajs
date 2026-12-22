import type { Permission } from "../../../lib/permissions/types.ts"

export type NavBranch = { to: string; items?: NavBranch[]; permissions?: Permission[]; containerOnly?: boolean }

// Prefix match that respects path-segment boundaries, so that a route like
// "/inventory-sources" is not considered a match for "/inventory". This keeps
// nested-route highlighting (e.g. "/inventory/123") while avoiding false
// positives for sibling routes that merely share a string prefix.
export const isPathActive = (pathname: string, to: string) => {
  const targetPath = to.split(/[?#]/, 1)[0]
  return pathname === targetPath || pathname.startsWith(targetPath + "/")
}

export const getIsOpen = (
  to: string,
  items: NavBranch[] | undefined,
  pathname: string
): boolean => {
  return isPathActive(pathname, to) || !!items?.some((item) =>
    getIsOpen(item.to, item.items, pathname)
  )
}

/** Preserve the tree while filtering denied branches at every depth. */
export const filterPermittedNavItems = <T extends NavBranch>(
  items: T[], hasAllPermissions: (permissions: Permission[]) => boolean
): T[] => items.flatMap(item => {
  const children = item.items ? filterPermittedNavItems(item.items, hasAllPermissions) : undefined
  const permitted = !item.permissions?.length || hasAllPermissions(item.permissions)
  if ((!permitted || item.containerOnly) && !children?.length) return []
  return [{ ...item, ...(!permitted ? { containerOnly: true } : {}), ...(children ? { items: children } : {}) }]
})

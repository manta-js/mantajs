import { useMemo } from "react"
import { usePermissions } from "../../../providers/permissions-provider"
import type { INavItem } from "./nav-item"

import { filterPermittedNavItems } from "./nav-rules"
export { filterPermittedNavItems } from "./nav-rules"

export const usePermittedNavItems = (items: INavItem[]): INavItem[] => {
  const { hasAllPermissions } = usePermissions()

  return useMemo(
    () => filterPermittedNavItems(items, hasAllPermissions),
    [items, hasAllPermissions]
  )
}

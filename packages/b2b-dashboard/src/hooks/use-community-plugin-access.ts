import { useMemo } from "react"
import { useQuery } from "@tanstack/react-query"
import { modulesQueryOptions, RBAC_MODULE_KEY } from "./api/modules"
import { useMe } from "./api/users"

/**
 * Community compatibility for default Admin plugins. The installed module
 * list is the server's authority for whether legacy Admin access applies.
 * Enterprise access control remains unsupported by this dashboard: the
 * protected route blocks it, and plugin checks independently fail closed.
 */
interface CommunityPluginAccess {
  policy: null
  roles: []
  isLoading: boolean
  hasPermission: (permission: string) => boolean
  hasAnyPermission: (permissions: string[]) => boolean
  hasAllPermissions: (permissions: string[]) => boolean
  can: (resource: string, operation: string) => boolean
  hasRole: (role: string, match?: "assigned" | "covers") => boolean
  hasAnyRole: (roles: string[], match?: "assigned" | "covers") => boolean
  hasAllRoles: (roles: string[], match?: "assigned" | "covers") => boolean
}

export const useCommunityPluginAccess = (): CommunityPluginAccess => {
  const modules = useQuery(modulesQueryOptions)
  const me = useMe()
  const installed = modules.data?.modules
  const isLoading = modules.isPending || modules.isFetching || me.isPending || me.isFetching
  const communityAdmin =
    modules.isSuccess &&
    me.isSuccess &&
    typeof me.user?.id === "string" &&
    me.user.id.trim().length > 0 &&
    !isLoading &&
    Array.isArray(installed) &&
    installed.every((module) => module && typeof module.key === "string" && module.key.trim().length > 0) &&
    !installed.some((module) => module.key === RBAC_MODULE_KEY)

  return useMemo<CommunityPluginAccess>(() => {
    // All checks have the same answer only in legacy Admin mode. This grants
    // no server access: each plugin request still uses normal backend auth.
    const legacyAdminAccess = () => communityAdmin
    return {
      policy: null,
      roles: [],
      isLoading,
      hasPermission: legacyAdminAccess,
      hasAnyPermission: legacyAdminAccess,
      hasAllPermissions: legacyAdminAccess,
      can: legacyAdminAccess,
      hasRole: legacyAdminAccess,
      hasAnyRole: legacyAdminAccess,
      hasAllRoles: legacyAdminAccess,
    }
  }, [communityAdmin, isLoading])
}

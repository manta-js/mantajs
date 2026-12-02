import { Spinner } from "@medusajs/icons"
import { useQuery } from "@tanstack/react-query"
import { Navigate, Outlet, useLocation } from "react-router-dom"
import {
  RBAC_MODULE_KEY,
  isModuleInstalled,
  modulesQueryOptions,
} from "../../../hooks/api/modules"
import { useMe } from "../../../hooks/api/users"
import { SearchProvider } from "../../../providers/search-provider"
import { SidebarProvider } from "../../../providers/sidebar-provider"
import { EnterpriseAccessControlUnsupported } from "./enterprise-access-control-unsupported"

export const ProtectedRoute = () => {
  const location = useLocation()
  const modules = useQuery(modulesQueryOptions)
  const { user, isLoading: isLoadingUser } = useMe()

  if (isLoadingUser || modules.isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <Spinner className="animate-spin text-ui-fg-interactive" />
      </div>
    )
  }

  if (!user) {
    return <Navigate to="/login" state={{ from: location }} replace />
  }

  // Without the module list the dashboard cannot tell whether the server
  // uses Enterprise access control, so it does not render.
  if (modules.isError) {
    throw modules.error
  }

  // Role-based access control is a Medusa Enterprise feature. This community
  // dashboard does not support it and does not run against such a server.
  if (isModuleInstalled(modules.data?.modules, RBAC_MODULE_KEY)) {
    return <EnterpriseAccessControlUnsupported />
  }

  return (
    <SidebarProvider>
      <SearchProvider>
        <Outlet />
      </SearchProvider>
    </SidebarProvider>
  )
}

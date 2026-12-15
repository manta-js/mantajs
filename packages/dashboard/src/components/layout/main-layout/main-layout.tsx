// Type-only names for optional Core menu resources; Core owns registration and policies.
import type {} from "../../../types/company-rbac"
import {
  ArchiveBox,
  DocumentText,
  DocumentTextSolid,
  CreditCard,
  CheckCircle,
  BuildingStorefront,
  CogSixTooth,
  CurrencyDollar,
  EllipsisHorizontal,
  MagnifyingGlass,
  ListBullet,
  Adjustments,
  OpenRectArrowOut,
  Receipt,
  ReceiptPercent,
  ShoppingCart,
  SquaresPlus,
  Tag,
  UserGroup,
  Users,
} from "@medusajs/icons"
import { CORE_LAYOUT_IDS } from "@medusajs/admin-shared"
import { Avatar, clx, Divider, DropdownMenu, Text } from "@medusajs/ui"
import { Fragment, ReactNode } from "react"
import { useTranslation } from "react-i18next"

import { useStore } from "../../../hooks/api/store"
import { LayoutComposer } from "../../layout-composer"
import { PermissionGuard } from "../../common/permission-guard"
import { usePermissions } from "../../../providers/permissions-provider"
import type { Permission } from "../../../lib/permissions"
import { Skeleton } from "../../common/skeleton"
import { INavItem, NavItem, usePermittedNavItems, filterPermittedNavItems } from "../../layout/nav-item"
import { Shell } from "../../layout/shell"

import { Link, Navigate, useLocation, useNavigate } from "react-router-dom"
import { useLogout } from "../../../hooks/api"
import { useCommerceMenuState } from "../../../hooks/api/b2b"
import {
  B2B_PATH,
  b2bOnlyRedirect,
  b2bPluginRedirect,
  buildCommerceMenu,
  MenuIcon,
  MenuLink,
  MenuSection,
  isOwnedMenuPath,
} from "../../../lib/commerce-space/space"
import { queryClient } from "../../../lib/query-client"
import { useExtension } from "../../../providers/extension-provider"
import { useSearch } from "../../../providers/search-provider"
import { UserMenu } from "../user-menu"
import { useDocumentDirection } from "../../../hooks/use-document-direction"
import { CUSTOMIZE_IDS } from "../../layout-composer/constants"

export const MainLayout = () => {
  const redirect = useB2BOnlyRedirect()

  if (redirect === undefined) {
    return null
  }
  if (redirect) {
    return <Navigate to={redirect} replace />
  }

  return (
    <Shell>
      <MainSidebar />
    </Shell>
  )
}

/**
 * Manta selects registered B2B plugin adapters in both commerce modes.
 * B2B-only stores also redirect native B2C pages to their B2B counterparts.
 * Standalone plugins retain their generic pages when Core is absent.
 */
const useB2BOnlyRedirect = (): string | null | undefined => {
  const location = useLocation()
  const commerce = useCommerceMenuState()
  const { getExtensionRoutePaths } = useExtension()
  const pluginTarget = b2bPluginRedirect(location.pathname, getExtensionRoutePaths())
  const target = pluginTarget ?? b2bOnlyRedirect(location.pathname)

  if (!target) {
    return null
  }
  if (!commerce.ready) {
    return undefined
  }
  if (!commerce.b2b || (!pluginTarget && commerce.mode !== "b2b_only")) {
    return null
  }
  return `${target}${location.search}${location.hash}`
}

const MainSidebar = () => {
  return (
    <aside className="flex flex-1 flex-col justify-between overflow-y-auto">
      <div className="flex flex-1 flex-col">
        <PermissionGuard resource="store" operation="read"><div className="sticky top-0 bg-ui-bg-subtle">
            <Header />
            <div className="px-3">
              <Divider variant="dashed" />
            </div>
          </div></PermissionGuard>
        <div className="flex flex-1 flex-col justify-between">
          <div className="flex flex-1 flex-col">
            <SidebarRoutes />
          </div>
          <UtilitySection />
        </div>
        <div className="sticky bottom-0 bg-ui-bg-subtle">
          <UserSection />
        </div>
      </div>
    </aside>
  )
}

const Logout = () => {
  const { t } = useTranslation()
  const navigate = useNavigate()

  const { mutateAsync: logoutMutation } = useLogout()

  const handleLogout = async () => {
    await logoutMutation(undefined, {
      onSuccess: () => {
        /**
         * When the user logs out, we want to clear the query cache
         */
        queryClient.clear()
        navigate("/login")
      },
    })
  }

  return (
    <DropdownMenu.Item onClick={handleLogout}>
      <div className="flex items-center gap-x-2">
        <OpenRectArrowOut className="text-ui-fg-subtle" />
        <span>{t("app.menus.actions.logout")}</span>
      </div>
    </DropdownMenu.Item>
  )
}

const Header = () => {
  const { t } = useTranslation()
  const { store, isPending, isError, error } = useStore()
  const direction = useDocumentDirection()
  const name = store?.name
  const fallback = store?.name?.slice(0, 1).toUpperCase()

  const isLoaded = !isPending && !!store && !!name && !!fallback

  if (isError) {
    throw error
  }

  return (
    <div className="w-full p-3">
      <DropdownMenu dir={direction}>
        <DropdownMenu.Trigger
          disabled={!isLoaded}
          className={clx(
            "grid w-full grid-cols-[24px_1fr_15px] items-center gap-x-3 rounded-md bg-ui-bg-subtle p-0.5 pe-2 outline-hidden transition-fg",
            "hover:bg-ui-bg-subtle-hover",
            "data-[state=open]:bg-ui-bg-subtle-hover",
            "focus-visible:shadow-borders-focus"
          )}
        >
          {fallback ? (
            <Avatar variant="squared" size="xsmall" fallback={fallback} />
          ) : (
            <Skeleton className="h-6 w-6 rounded-md" />
          )}
          <div className="block overflow-hidden text-start">
            {name ? (
              <Text
                size="small"
                weight="plus"
                leading="compact"
                className="truncate"
              >
                {store.name}
              </Text>
            ) : (
              <Skeleton className="h-[9px] w-[120px]" />
            )}
          </div>
          <EllipsisHorizontal className="text-ui-fg-muted" />
        </DropdownMenu.Trigger>
        {isLoaded && (
          <DropdownMenu.Content className="w-(--radix-dropdown-menu-trigger-width) min-w-0">
            <div className="flex items-center gap-x-3 px-2 py-1">
              <Avatar variant="squared" size="small" fallback={fallback} />
              <div className="flex flex-col overflow-hidden">
                <Text
                  size="small"
                  weight="plus"
                  leading="compact"
                  className="truncate"
                >
                  {name}
                </Text>
                <Text
                  size="xsmall"
                  leading="compact"
                  className="text-ui-fg-subtle"
                >
                  {t("app.nav.main.store")}
                </Text>
              </div>
            </div>
            <DropdownMenu.Separator />
            <DropdownMenu.Item className="gap-x-2" asChild>
              <Link to="/settings/store">
                <BuildingStorefront className="text-ui-fg-subtle" />
                {t("app.nav.main.storeSettings")}
              </Link>
            </DropdownMenu.Item>
            <DropdownMenu.Separator />
            <Logout />
          </DropdownMenu.Content>
        )}
      </DropdownMenu>
    </div>
  )
}

const NATIVE_MENU_PERMISSIONS: Record<string, Permission> = {
  "/approvals": "b2b_company:read", "/companies": "b2b_company:read", "/company-groups": "b2b_company_group:read", "/invitations": "b2b_company:read", "/admission-requests": "b2b_company:read", "/carts": "b2b_company:read", "/draft-orders": "order:read", "/sales-proposals": "order:read", "/quote-requests": "order:read",
  "/payments": "payment:read", "/bank-transfers": "order:read", "/company-credits": "company_credit_account:read", "/company-wishlists": "store:read", "/product-lists": "store:read", "/settings/purchase-rules": "b2b_company:read",
  "/orders": "order:read", "/products": "product:read", "/collections": "product_collection:read", "/categories": "product_category:read", "/product-options": "product_option:read", "/inventory": "inventory_item:read", "/reservations": "reservation_item:read", "/customers": "customer:read", "/buyers": "customer:read", "/customer-groups": "customer_group:read", "/promotions": "promotion:read", "/campaigns": "campaign:read", "/price-lists": "price_list:read",
}
const menuPermissions = (to: string): Permission[] | undefined => {
  const nativePath = to.split("?")[0].replace(/^\/b2b(?=\/)/, "")
  if (nativePath === "/payments") return ["payment:read", "order:read"]
  const permission = NATIVE_MENU_PERMISSIONS[nativePath]
  return permission ? [permission] : undefined
}

const MENU_ICONS: Record<MenuIcon, ReactNode> = {
  orders: <Receipt />,
  salesProposals: <DocumentText />,
  documents: <DocumentTextSolid />,
  approvals: <CheckCircle />,
  carts: <ShoppingCart />,
  products: <Tag />,
  inventory: <ArchiveBox />,
  customers: <Users />,
  companies: <UserGroup />,
  promotions: <ReceiptPercent />,
  priceLists: <CurrencyDollar />,
  payments: <CreditCard />,
  lists: <ListBullet />,
  rules: <Adjustments />,
}

type NavSection = {
  id: MenuSection["id"]
  heading?: string
  routes: Omit<INavItem, "pathname">[]
}

/**
 * The core menu: the native one without the Manta Core plugin, otherwise the
 * sections of the commerce mode. Null until the commerce settings answer.
 */
const useCoreSections = (): NavSection[] | null => {
  const { hasAllPermissions } = usePermissions()
  const { t } = useTranslation()
  const { getExtensionRoutePaths } = useExtension()
  const commerce = useCommerceMenuState()

  if (!commerce.ready) {
    return null
  }

  const toItem = (link: MenuLink): Omit<INavItem, "pathname"> => ({
    icon: link.icon ? MENU_ICONS[link.icon] : undefined,
    label: t(link.label as never),
    to: link.to,
    permissions: menuPermissions(link.to),
    items: (link.items ?? []).map(toItem),
  })

  return buildCommerceMenu(commerce.mode, {
    b2b: commerce.b2b,
    extensionRoutes: getExtensionRoutePaths(),
  }).map((section) => ({
    id: section.id,
    heading: section.heading ? t(section.heading as never) : undefined,
    routes: filterPermittedNavItems(section.links.map(toItem), hasAllPermissions),
  }))
}

const Searchbar = () => {
  const { t } = useTranslation()
  const { toggleSearch } = useSearch()

  return (
    <div>
      <button
        onClick={toggleSearch}
        className={clx(
          "flex w-full items-center gap-x-2.5 rounded-md bg-ui-bg-subtle px-2 py-1 text-ui-fg-subtle outline-hidden",
          "hover:bg-ui-bg-subtle-hover",
          "focus-visible:shadow-borders-focus"
        )}
      >
        <MagnifyingGlass />
        <div className="flex-1 text-start">
          <Text size="small" leading="compact" weight="plus">
            {t("app.search.label")}
          </Text>
        </div>
        <Text size="small" leading="compact" className="text-ui-fg-muted">
          ⌘K
        </Text>
      </button>
    </div>
  )
}

/**
 * The customizable nav. Every top-level route(core and extensions) is
 * fed to the `LayoutComposer` as its own entry, so each can be reordered/hidden
 * (and its children reordered) independently in edit mode.
 */
const SectionHeading = ({ label }: { label: string }) => (
  <Text
    size="xsmall"
    weight="plus"
    leading="compact"
    className="px-2 pb-1 pt-3 text-ui-fg-muted"
  >
    {label}
  </Text>
)

const SidebarRoutes = () => {
  const sections = useCoreSections()

  const { getMenu } = useExtension()
  const permittedMenuItems = usePermittedNavItems(getMenu("coreExtensions"))
  // Without Core, standalone plugins retain their normal native entries.
  const managed = new Set(["/company-credits", "/company-lists", "/product-lists", "/bank-transfers", "/documents", "/settings/purchase-rules"])
  const menuItems = sections?.some(section => section.id === "b2b")
    ? permittedMenuItems.filter(item => !managed.has(item.to.split("?")[0]) && !isOwnedMenuPath(item.to.split("?")[0]))
    : permittedMenuItems

  if (!sections) {
    return (
      <div className="flex flex-col gap-y-2 px-5 py-4">
        {Array.from({ length: 6 }, (_, i) => (
          <Skeleton key={i} className="h-4 w-full" />
        ))}
      </div>
    )
  }

  const coreRoutes = sections.flatMap((section) => section.routes)

  menuItems.forEach((item) => {
    if (item.nested) {
      const route = coreRoutes.find((route) => route.to === item.nested)
      if (route && !route.items?.some((child) => child.to === item.to)) {
        route.items = [...(route.items ?? []), item]
      }
    }
  })

  const b2bSection = sections.find((section) => section.id === "b2b")
  const inB2BSection = (item: INavItem) =>
    !!b2bSection && item.to.startsWith(`${B2B_PATH}/`)
  const topLevelItems = menuItems.filter((item) => !item.nested)
  const b2bExtensionItems = topLevelItems.filter(inB2BSection)
  const extensionItems = topLevelItems.filter((item) => !inB2BSection(item))

  const toExtensionEntry = (item: INavItem) => (
    <LayoutComposer.Entry id={`nav:${item.to}`} key={item.to}>
      <NavItem
        key={item.to}
        to={item.to}
        label={item.label}
        icon={item.icon ? item.icon : <SquaresPlus />}
        items={item.items}
        translationNs={item.translationNs}
        type="extension"
      />
    </LayoutComposer.Entry>
  )

  return (
    <nav className="py-3">
      <div className="px-3">
        <LayoutComposer
          widgetsZonePrefix="sidebar"
          preferredLayoutId={CORE_LAYOUT_IDS.SINGLE_COLUMN}
          hasOutlet={false}
          disableWidgets
          customizeId={CUSTOMIZE_IDS.MAIN_SIDEBAR}
          controlSize="small"
          layoutProps={{
            className: "gap-y-1",
          }}
          sections={{
            main: (
              <>
                <LayoutComposer.Entry id="Searchbar">
                  <Searchbar />
                </LayoutComposer.Entry>
                {sections.map((section) => (
                  <Fragment key={section.id}>
                    {section.heading && (
                      <LayoutComposer.Entry id={`nav-heading:${section.id}`}>
                        <SectionHeading label={section.heading} />
                      </LayoutComposer.Entry>
                    )}
                    {section.routes.map((route) => (
                      <LayoutComposer.Entry
                        id={`nav:${route.to}`}
                        key={route.to}
                      >
                        <NavItem key={route.to} {...route} />
                      </LayoutComposer.Entry>
                    ))}
                    {section === b2bSection &&
                      b2bExtensionItems.map(toExtensionEntry)}
                  </Fragment>
                ))}
                {extensionItems.map(toExtensionEntry)}
              </>
            ),
          }}
        />
      </div>
    </nav>
  )
}

const UtilitySection = () => {
  const location = useLocation()
  const { t } = useTranslation()
  const { getWidgets } = useExtension()

  return (
    <div className="flex flex-col gap-y-2 px-3 py-3">
      {getWidgets("sidebar.settings.before").map((Component, i) => {
        return <Component key={i} />
      })}
      <NavItem
        label={t("app.nav.settings.header")}
        to="/settings"
        from={location.pathname}
        icon={<CogSixTooth />}
      />
    </div>
  )
}

const UserSection = () => {
  return (
    <div>
      <div className="px-3">
        <Divider variant="dashed" />
      </div>
      <UserMenu />
    </div>
  )
}

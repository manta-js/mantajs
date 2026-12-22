import {
  DndContext,
  DragEndEvent,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
} from "@dnd-kit/core"
import {
  SortableContext,
  arrayMove,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable"
import { CSS } from "@dnd-kit/utilities"
import { DotsSix, Eye, EyeSlash } from "@medusajs/icons"
import { IconButton, Kbd, Text, clx } from "@medusajs/ui"
import { Collapsible as RadixCollapsible } from "radix-ui"
import {
  ComponentProps,
  PropsWithChildren,
  ReactNode,
  useCallback,
  useEffect,
  useState,
} from "react"
import { useTranslation } from "react-i18next"
import { NavLink, To, useLocation } from "react-router-dom"
import { useLayoutEdit } from "../../../hooks/use-layout-edit"
import { useGlobalShortcuts } from "../../../providers/keybind-provider/hooks"
import { ConditionalTooltip } from "../../common/conditional-tooltip"
import { B2B_PLUGIN_PAGES } from "../../../lib/commerce-space/space"
import { getIsOpen, isPathActive } from "./nav-rules"
import type { Permission } from "../../../lib/permissions"

type ItemType = "core" | "extension" | "setting"

export type INavItem = {
  icon?: ReactNode
  label: string
  to: string
  items?: INavItem[]
  type?: ItemType
  from?: string
  nested?: string
  translationNs?: string
  /**
   * The permissions the user must all hold to see the item.
   */
  containerOnly?: boolean
  permissions?: Permission[]
}

const BASE_NAV_LINK_CLASSES =
  "text-ui-fg-subtle transition-fg hover:bg-ui-bg-subtle-hover flex items-center gap-x-2 rounded-md py-0.5 pl-0.5 pr-2 outline-hidden [&>svg]:text-ui-fg-subtle focus-visible:shadow-borders-focus"
const ACTIVE_NAV_LINK_CLASSES =
  "bg-ui-bg-base shadow-elevation-card-rest text-ui-fg-base hover:bg-ui-bg-base"
const NESTED_NAV_LINK_CLASSES = "pl-[34px] pr-2 py-1 w-full text-ui-fg-muted"
const SETTING_NAV_LINK_CLASSES = "pl-2 py-1"

// React Router matches a NavLink by pathname alone. Within Sales Desk the
// native intent filter identifies the active child, even with other filters.
function matchesDeskView(target: string, search: string) {
  const [path, query] = target.split("?")
  return path !== B2B_PLUGIN_PAGES.salesProposals ||
    new URLSearchParams(query).get("intent") === new URLSearchParams(search).get("intent")
}

/** A denied parent can group authorized children without linking its resource. */
const NavDestination = ({ containerOnly, onContainerClick, ...props }: ComponentProps<typeof NavLink> & { containerOnly?: boolean; onContainerClick?: () => void }) => {
  if (!containerOnly) return <NavLink {...props} />
  const state = { isActive: false, isPending: false, isTransitioning: false }
  return <button type="button" onClick={onContainerClick} className={typeof props.className === "function" ? props.className(state) : props.className}>
    {typeof props.children === "function" ? props.children(state) : props.children}
  </button>
}

const NavItemTooltip = ({
  to,
  children,
}: PropsWithChildren<{ to: string }>) => {
  const { t } = useTranslation()
  const globalShortcuts = useGlobalShortcuts()
  const shortcut = globalShortcuts.find((s) => s.to === to)

  return (
    <ConditionalTooltip
      showTooltip={!!shortcut}
      maxWidth={9999} // Don't limit the width of the tooltip
      content={
        <div className="txt-compact-xsmall flex h-5 items-center justify-between gap-x-2 whitespace-nowrap">
          <span>{shortcut?.label}</span>
          <div className="flex items-center gap-x-1">
            {shortcut?.keys.Mac?.map((key, index) => (
              <div className="flex items-center gap-x-1" key={index}>
                <Kbd key={key}>{key}</Kbd>
                {index < (shortcut.keys.Mac?.length || 0) - 1 && (
                  <span className="txt-compact-xsmall text-ui-fg-muted">
                    {t("app.keyboardShortcuts.then")}
                  </span>
                )}
              </div>
            ))}
          </div>
        </div>
      }
      side="right"
      delayDuration={1500}
    >
      <div className="w-full">{children}</div>
    </ConditionalTooltip>
  )
}

type SubItemLinkProps = {
  item: INavItem
  isSetting: boolean
  navLinkClassNames: (props: {
    to: string
    isActive: boolean
    isNested?: boolean
    isSetting?: boolean
  }) => string
  getLinkTarget: (target: string) => To
}

const SubItemLink = ({
  item,
  isSetting,
  navLinkClassNames,
  getLinkTarget,
}: SubItemLinkProps) => {
  const { t } = useTranslation(item.translationNs as any)
  const itemLabel: string = item.translationNs ? t(item.label) : item.label

  const { pathname, search } = useLocation()
  const { editMode } = useLayoutEdit()
  const [open, setOpen] = useState(getIsOpen(item.to, item.items, pathname))
  useEffect(() => {
    setOpen(getIsOpen(item.to, item.items, pathname))
  }, [pathname, item.to, item.items])
  const link = (
    <NavItemTooltip to={item.to}>
      <NavDestination
        aria-current={matchesDeskView(item.to, search) ? "page" : false}
        containerOnly={item.containerOnly}
        onContainerClick={() => setOpen(value => !value)}
        to={getLinkTarget(item.to)}
        end
        className={({ isActive }) => {
          return clx(
            navLinkClassNames({
              to: item.to,
              isActive,
              isSetting,
              isNested: true,
            })
          )
        }}
      >
        <Text size="small" weight="plus" leading="compact">
          {itemLabel}
        </Text>
      </NavDestination>
    </NavItemTooltip>
  )
  if (!item.items?.length) return link
  return (
    <RadixCollapsible.Root open={editMode || open} onOpenChange={setOpen} className="w-full">
      <div className="flex items-center">
        {link}
        <RadixCollapsible.Trigger
          aria-label={itemLabel}
          className="text-ui-fg-muted rounded-sm px-1 focus-visible:shadow-borders-focus"
        >
          <span aria-hidden="true">{open || editMode ? "−" : "+"}</span>
        </RadixCollapsible.Trigger>
      </div>
      <RadixCollapsible.Content>
        <ul className="ml-3 flex flex-col gap-y-0.5">
          <NavSubItems parentTo={item.to} items={item.items} isSetting={isSetting}
            navLinkClassNames={navLinkClassNames} getLinkTarget={getLinkTarget} />
        </ul>
      </RadixCollapsible.Content>
    </RadixCollapsible.Root>
  )
}

const NavItemSubItem = (props: SubItemLinkProps) => {
  return (
    <li className="flex min-h-7 items-start">
      <SubItemLink {...props} />
    </li>
  )
}

const SortableSubItem = ({
  id,
  hidden,
  onToggleHidden,
  ...props
}: SubItemLinkProps & {
  id: string
  hidden: boolean
  onToggleHidden: () => void
}) => {
  const { t } = useTranslation()
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id })

  const style = {
    transform: CSS.Translate.toString(transform),
    transition,
  }

  return (
    <li
      ref={setNodeRef}
      style={style}
      className={clx(
        "flex min-h-7 items-start gap-x-1",
        isDragging && "opacity-50"
      )}
    >
      <button
        type="button"
        className="cursor-grab touch-none rounded-sm p-0.5 text-ui-fg-muted focus:outline-hidden [&>svg]:h-3.5 [&>svg]:w-3.5"
        {...attributes}
        {...listeners}
        aria-label={t("layout.dragToReorder")}
      >
        <DotsSix />
      </button>
      <IconButton
        size="2xsmall"
        variant="transparent"
        onClick={onToggleHidden}
        aria-label={hidden ? t("actions.show") : t("actions.hide")}
        className="h-3.5 w-3.5 p-0.5"
      >
        {hidden ? <EyeSlash /> : <Eye />}
      </IconButton>
      <div className={clx("min-w-0 flex-1", hidden && "opacity-30 grayscale")}>
        <SubItemLink {...props} />
      </div>
    </li>
  )
}

/**
 * Renders a route's nested children, applying the saved order. In layout edit
 * mode they become a self-contained vertical sortable (its own `DndContext`, so
 * it doesn't interfere with the composer's entry-level drag), scoped to this
 * route — child ids embed the parent path, so moves never cross routes.
 */
const NavSubItems = ({
  parentTo,
  items,
  isSetting,
  navLinkClassNames,
  getLinkTarget,
}: {
  parentTo: string
  items: INavItem[]
  isSetting: boolean
  navLinkClassNames: SubItemLinkProps["navLinkClassNames"]
  getLinkTarget: SubItemLinkProps["getLinkTarget"]
}) => {
  const { editMode, orderChildren, setChildrenOrder, isHidden, toggleHidden } =
    useLayoutEdit()
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } })
  )
  const childId = useCallback(
    (to: string) => `nav-child:${parentTo}:${to}`,
    [parentTo]
  )

  const ordered = orderChildren(items, (it) => childId(it.to))
  const shared = { isSetting, navLinkClassNames, getLinkTarget }

  if (!editMode) {
    return (
      <>
        {ordered
          .filter((item) => !isHidden(childId(item.to)))
          .map((item) => (
            <NavItemSubItem key={item.to} item={item} {...shared} />
          ))}
      </>
    )
  }

  const ids = ordered.map((it) => childId(it.to))

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event
    if (!over || active.id === over.id) {
      return
    }
    const oldIndex = ids.indexOf(active.id as string)
    const newIndex = ids.indexOf(over.id as string)
    if (oldIndex < 0 || newIndex < 0) {
      return
    }
    setChildrenOrder(arrayMove(ids, oldIndex, newIndex))
  }

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCenter}
      onDragEnd={handleDragEnd}
    >
      <SortableContext items={ids} strategy={verticalListSortingStrategy}>
        {ordered.map((item) => (
          <SortableSubItem
            key={item.to}
            id={childId(item.to)}
            item={item}
            hidden={isHidden(childId(item.to))}
            onToggleHidden={() => toggleHidden(childId(item.to))}
            {...shared}
          />
        ))}
      </SortableContext>
    </DndContext>
  )
}

export const NavItem = ({
  icon,
  label,
  to,
  items,
  type = "core",
  from,
  translationNs,
  containerOnly,
}: INavItem) => {
  const { t } = useTranslation(translationNs as any)
  const { pathname, search } = useLocation()
  const activeBranch = getIsOpen(to, items, pathname)
  const [open, setOpen] = useState(activeBranch)
  // While the layout is being edited, force the nested list open so every
  // route's children are visible and reorderable, not just the active route's.
  const { editMode } = useLayoutEdit()

  // Use translation if translationNs is provided, otherwise use label as-is
  const displayLabel: string = translationNs ? t(label) : label

  useEffect(() => {
    setOpen(activeBranch)
  }, [pathname, activeBranch])

  const navLinkClassNames = useCallback(
    ({
      to,
      isActive,
      isNested = false,
      isSetting = false,
    }: {
      to: string
      isActive: boolean
      isNested?: boolean
      isSetting?: boolean
    }) => {
      if (["core", "setting"].includes(type)) {
        isActive = isPathActive(pathname, to) && matchesDeskView(to, search)
      }

      return clx(BASE_NAV_LINK_CLASSES, {
        [NESTED_NAV_LINK_CLASSES]: isNested,
        [ACTIVE_NAV_LINK_CLASSES]: isActive && !editMode,
        [SETTING_NAV_LINK_CLASSES]: isSetting,
      })
    },
    [type, pathname, search, editMode]
  )

  const getLinkTarget = useCallback(
    (target: string) => {
      if (pathname === target && search && target !== B2B_PLUGIN_PAGES.salesProposals) {
        return { pathname: target, search }
      }

      return target
    },
    [pathname, search]
  )

  const isSetting = type === "setting"

  return (
    <div>
      {!containerOnly && (
        <NavItemTooltip to={to}>
          <NavDestination
            aria-current={matchesDeskView(to, search) ? "page" : false}
            to={getLinkTarget(to)}
            end={items?.some((i) => i.to === pathname)}
            state={
              from
                ? {
                    from,
                  }
                : undefined
            }
            className={({ isActive }) => {
              return clx(navLinkClassNames({ isActive, isSetting, to }), {
                "max-lg:hidden": !!items?.length,
              })
            }}
          >
            {type !== "setting" && (
              <div className="flex size-6 items-center justify-center">
                <Icon icon={icon} type={type} />
              </div>
            )}
            <Text size="small" weight="plus" leading="compact">
              {displayLabel}
            </Text>
          </NavDestination>
        </NavItemTooltip>
      )}
      {items && items.length > 0 && (
        <RadixCollapsible.Root open={editMode || open} onOpenChange={setOpen}>
          <RadixCollapsible.Trigger
            className={clx(
              "flex w-full items-center gap-x-2 rounded-md py-0.5 pl-0.5 pr-2 text-ui-fg-subtle outline-hidden transition-fg hover:bg-ui-bg-subtle-hover hover:text-ui-fg-base",
              { "lg:hidden": !containerOnly },
              { "pl-2": isSetting }
            )}
          >
            <div className="flex size-6 items-center justify-center">
              <Icon icon={icon} type={type} />
            </div>
            <Text size="small" weight="plus" leading="compact">
              {displayLabel}
            </Text>
            {containerOnly && <span aria-hidden="true" className="ms-auto">{open || editMode ? "−" : "+"}</span>}
          </RadixCollapsible.Trigger>
          <RadixCollapsible.Content>
            <div className="flex flex-col gap-y-0.5 pb-2 pt-0.5">
              <ul className="flex flex-col gap-y-0.5">
                {!containerOnly && <li className="flex w-full items-center gap-x-1 lg:hidden">
                  <NavItemTooltip to={to}>
                    <NavLink
                      aria-current={matchesDeskView(to, search) ? "page" : false}
                      to={getLinkTarget(to)}
                      end
                      className={({ isActive }) => {
                        return clx(
                          navLinkClassNames({
                            to,
                            isActive,
                            isSetting,
                            isNested: true,
                          })
                        )
                      }}
                    >
                      <Text size="small" weight="plus" leading="compact">
                        {displayLabel}
                      </Text>
                    </NavLink>
                  </NavItemTooltip>
                </li>}
                <NavSubItems
                  parentTo={to}
                  items={items}
                  isSetting={isSetting}
                  navLinkClassNames={navLinkClassNames}
                  getLinkTarget={getLinkTarget}
                />
              </ul>
            </div>
          </RadixCollapsible.Content>
        </RadixCollapsible.Root>
      )}
    </div>
  )
}

const Icon = ({ icon, type }: { icon?: ReactNode; type: ItemType }) => {
  if (!icon) {
    return null
  }

  return type === "extension" ? (
    <div className="flex h-5 w-5 items-center justify-center rounded-[4px] bg-ui-bg-base shadow-borders-base">
      <div className="h-[15px] w-[15px] overflow-hidden rounded-xs">{icon}</div>
    </div>
  ) : (
    icon
  )
}

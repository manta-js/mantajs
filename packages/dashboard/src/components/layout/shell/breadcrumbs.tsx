import { TriangleRightMini } from "@medusajs/icons"
import { clx } from "@medusajs/ui"
import { ReactNode } from "react"
import { useTranslation } from "react-i18next"
import { Link, UIMatch, useLocation, useMatches } from "react-router-dom"
import { contextualizeBreadcrumbs } from "./breadcrumb-context"
import { useRememberedSearch } from "./use-remembered-search"

export const Breadcrumbs = () => {
  const { pathname } = useLocation()
  const { t } = useTranslation()
  const withRememberedSearch = useRememberedSearch()
  const matches = useMatches() as unknown as UIMatch<
    unknown,
    {
      breadcrumb?: (match?: UIMatch) => string | ReactNode
    }
  >[]

  const routeCrumbs = matches
    .filter((match) => match.handle?.breadcrumb)
    .map((match) => {
      const handle = match.handle

      let label: string | ReactNode | undefined = undefined

      try {
        label = handle.breadcrumb?.(match)
      } catch (error) {
        // noop
      }

      if (!label) {
        return null
      }

      return {
        label: label,
        path: match.pathname,
      }
    })
    .filter(Boolean) as { label: string | ReactNode; path: string }[]

  const crumbs = contextualizeBreadcrumbs<string | ReactNode>(pathname, routeCrumbs, {
    catalog: t("b2b.menu.catalogHeading", { defaultValue: "Catalogue" }),
    sales: t("b2b.menu.sales", { defaultValue: "Sales" }),
    b2b: t("b2b.menu.b2bHeading", { defaultValue: "B2B" }),
    b2c: t("b2b.menu.b2cHeading", { defaultValue: "B2C" }),
  })

  return (
    <ol
      className={clx(
        "txt-compact-small-plus flex select-none items-center text-ui-fg-muted"
      )}
    >
      {crumbs.map((crumb, index) => {
        const isLast = index === crumbs.length - 1
        const isSingle = crumbs.length === 1

        return (
          <li key={index} className={clx("flex items-center")}>
            {!crumb.path ? <span>{crumb.label}</span> : !isLast ? (
              <Link
                className="transition-fg hover:text-ui-fg-subtle"
                to={withRememberedSearch(crumb.path)}
              >
                {crumb.label}
              </Link>
            ) : (
              <div>
                {!isSingle && <span className="block lg:hidden">...</span>}
                <span
                  key={index}
                  className={clx({
                    "hidden lg:block": !isSingle,
                  })}
                >
                  {crumb.label}
                </span>
              </div>
            )}
            {!isLast && (
              <span className="mx-2">
                <TriangleRightMini className="rtl:rotate-180" />
              </span>
            )}
          </li>
        )
      })}
    </ol>
  )
}


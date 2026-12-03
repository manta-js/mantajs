import { PropsWithChildren, useEffect, useState } from "react"
import { useLocation } from "react-router-dom"
import { Search } from "../../components/search"
import { useCommerceMenuState } from "../../hooks/api/b2b"
import { searchSpace } from "../../lib/commerce-space/space"
import { CommerceSpaceProvider } from "../commerce-space-provider"
import { useSidebar } from "../sidebar-provider"
import { SearchContext } from "./search-context"

export const SearchProvider = ({ children }: PropsWithChildren) => {
  const [open, setOpen] = useState(false)
  const { mobile, toggle } = useSidebar()
  const { pathname } = useLocation()
  const space = searchSpace(useCommerceMenuState(), pathname)

  const toggleSearch = () => {
    const update = !open

    /**
     * If the mobile sidebar is open, then make sure
     * to close it when opening the search
     */
    if (update && mobile) {
      toggle("mobile")
    }

    setOpen(update)
  }

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "k" && (e.metaKey || e.ctrlKey)) {
        setOpen((prev) => !prev)
      }
    }

    document.addEventListener("keydown", onKeyDown)

    return () => {
      document.removeEventListener("keydown", onKeyDown)
    }
  }, [])

  return (
    <SearchContext.Provider
      value={{
        open,
        onOpenChange: setOpen,
        toggleSearch,
      }}
    >
      {children}
      <CommerceSpaceProvider space={space}>
        <Search />
      </CommerceSpaceProvider>
    </SearchContext.Provider>
  )
}

import { redirect } from "react-router-dom"

/** Compatibility URL only. The settings page and its writes belong to Core. */
export const loader = () => redirect("/settings/company-commerce")
export const Component = () => null

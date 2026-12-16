import { redirect } from "react-router-dom"

/** Compatibility URL only. Composition belongs to code; Company access remains a business setting. */
export const loader = () => redirect("/settings/company-access")
export const Component = () => null

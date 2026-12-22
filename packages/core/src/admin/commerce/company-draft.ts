/**
 * Draft orders of the B2B space. The Manta Core plugin creates a Company draft
 * from trusted Company data: the merchant names the Company, the transaction
 * contact, an optional delivery address, the region and the sales channel.
 * The billing address is the Company's own and is never sent.
 */

export const B2B_DRAFT_ORDERS_PATH = "/admin/b2b/draft-orders"

export const companyBuyersPath = (companyId: string) =>
  `/admin/b2b/companies/${encodeURIComponent(companyId)}/buyers`

export const companyAddressesPath = (companyId: string) =>
  `/admin/b2b/companies/${encodeURIComponent(companyId)}/addresses`

export type CompanyDraftFormValues = {
  company_id: string
  /** Required active Company Buyer; a registered login is not required. */
  customer_id: string
  /** Transaction contact of the draft. */
  email: string
  shipping_address_id: string
  region_id: string
  sales_channel_id: string
}

/** Body of `POST /admin/b2b/draft-orders`, which accepts no other key. */
export type CompanyDraftCreateInput = {
  company_id: string
  region_id: string
  sales_channel_id: string
  shipping_address_id: string | null
  email: string
  customer_id: string
}

export const companyDraftCreateInput = (
  values: CompanyDraftFormValues
): CompanyDraftCreateInput => {
  if (!values.customer_id.trim()) throw new Error("Choose a Buyer of the Company")
  return {
    company_id: values.company_id,
    region_id: values.region_id,
    sales_channel_id: values.sales_channel_id,
    shipping_address_id: values.shipping_address_id === "__checkout__" ? null : values.shipping_address_id,
    email: values.email.trim(),
    customer_id: values.customer_id,
  }
}

/**
 * The transaction contact of an order or a draft: the email it was placed
 * with. Neither the customer record behind it nor the user who entered it
 * stands in for a missing contact.
 */
export const transactionContact = (row: { email?: string | null }) =>
  row.email?.trim() || undefined

export type CompanyAddress = {
  id: string
  kind: "billing" | "shipping"
  label?: string | null
  is_default_shipping?: boolean | null
  address_1?: string | null
  address_2?: string | null
  postal_code?: string | null
  city?: string | null
  country_code?: string | null
}

export const companyAddressLabel = (address: CompanyAddress) =>
  [
    address.label,
    [address.address_1, address.address_2].filter(Boolean).join(" "),
    [address.postal_code, address.city].filter(Boolean).join(" "),
    address.country_code?.toUpperCase(),
  ]
    .filter(Boolean)
    .join(", ")

/**
 * The address the server ships to when none is named: the default shipping
 * address, else the first shipping address, else the billing address.
 */
export const defaultCompanyAddressId = (addresses: CompanyAddress[]) =>
  (
    addresses.find((a) => a.kind === "shipping" && a.is_default_shipping) ??
    addresses.find((a) => a.kind === "shipping") ??
    addresses.find((a) => a.kind === "billing")
  )?.id

export type CompanyBuyer = {
  customer_id: string
  customer?: {
    email?: string | null
    first_name?: string | null
    last_name?: string | null
  } | null
}

export const companyBuyerOption = (buyer: CompanyBuyer) => {
  const name = [buyer.customer?.first_name, buyer.customer?.last_name]
    .filter(Boolean)
    .join(" ")
  const email = buyer.customer?.email ?? ""
  return {
    value: buyer.customer_id,
    label: name && email ? `${name} (${email})` : name || email || buyer.customer_id,
    email,
  }
}

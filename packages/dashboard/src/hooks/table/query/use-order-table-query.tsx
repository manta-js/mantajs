import { HttpTypes } from "@medusajs/types"
import { useQueryParams } from "../../use-query-params"
import { useCommerceSpace } from "../../../providers/commerce-space-provider"

type UseOrderTableQueryProps = {
  prefix?: string
  pageSize?: number
}

export const useOrderTableQuery = ({
  prefix,
  pageSize = 20,
}: UseOrderTableQueryProps) => {
  const { space } = useCommerceSpace()
  const queryObject = useQueryParams(
    [
      "offset",
      "q",
      "created_at",
      "updated_at",
      "region_id",
      "sales_channel_id",
      // "payment_status",
      // "fulfillment_status",
      "order",
      "total",
      ...(space === "b2b" ? ["company_id", "status"] : []),
    ],
    prefix
  )

  const {
    offset,
    sales_channel_id,
    created_at,
    updated_at,
    // fulfillment_status,
    // payment_status,
    region_id,
    q,
    order,
    company_id,
    status,
    // total,
  } = queryObject

  const searchParams: HttpTypes.AdminOrderFilters & { company_id?: string } = {
    limit: pageSize,
    offset: offset ? Number(offset) : 0,
    sales_channel_id: sales_channel_id?.split(","),
    // fulfillment_status: fulfillment_status?.split(","),
    // payment_status: payment_status?.split(","),
    created_at: created_at ? JSON.parse(created_at) : undefined,
    updated_at: updated_at ? JSON.parse(updated_at) : undefined,
    region_id: region_id?.split(","),
    order: order ? order : "-created_at",
    q,
    ...(space === "b2b"
      ? {
          company_id,
          status: status?.split(",") as HttpTypes.AdminOrderFilters["status"],
        }
      : {}),
    // total: total ? JSON.parse(total) : undefined,
  }

  return {
    searchParams,
    raw: queryObject,
  }
}

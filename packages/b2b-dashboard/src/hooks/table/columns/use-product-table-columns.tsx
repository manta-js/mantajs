import type { DataTableColumnDef } from "@medusajs/ui"
import { useMemo } from "react"

import {
  CollectionCell,
  CollectionHeader,
} from "../../../components/table/table-cells/product/collection-cell/collection-cell"
import {
  ProductCell,
  ProductHeader,
} from "../../../components/table/table-cells/product/product-cell"
import {
  ProductStatusCell,
  ProductStatusHeader,
} from "../../../components/table/table-cells/product/product-status-cell"
import {
  SalesChannelHeader,
  SalesChannelsCell,
} from "../../../components/table/table-cells/product/sales-channels-cell"
import {
  VariantCell,
  VariantHeader,
} from "../../../components/table/table-cells/product/variant-cell"
import { HttpTypes } from "@medusajs/types"

type ProductCellContext = { row: { original: HttpTypes.AdminProduct } }

export const useProductTableColumns = () => {

  return useMemo(
    () => [
      {
        id: "product",
        header: () => <ProductHeader />,
        cell: ({ row }: ProductCellContext) => <ProductCell product={row.original} />,
      },
      {
        accessorKey: "collection",
        header: () => <CollectionHeader />,
        cell: ({ row }: ProductCellContext) => (
          <CollectionCell collection={row.original.collection} />
        ),
      },
      {
        accessorKey: "sales_channels",
        header: () => <SalesChannelHeader />,
        cell: ({ row }: ProductCellContext) => (
          <SalesChannelsCell salesChannels={row.original.sales_channels} />
        ),
      },
      {
        accessorKey: "variants",
        header: () => <VariantHeader />,
        cell: ({ row }: ProductCellContext) => (
          <VariantCell variants={row.original.variants} />
        ),
      },
      {
        accessorKey: "status",
        header: () => <ProductStatusHeader />,
        cell: ({ row }: ProductCellContext) => <ProductStatusCell status={row.original.status} />,
      },
    ],
    []
  )
}

// The two table engines share these plain column definitions. Their callbacks
// consume only row.original, so neither engine's CellContext leaks across the
// boundary. Keep the native UI table's declaration on its public type.
export const useProductDataTableColumns = (): DataTableColumnDef<HttpTypes.AdminProduct, unknown>[] =>
  useProductTableColumns()

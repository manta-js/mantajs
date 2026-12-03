import { createColumnHelper } from "@tanstack/react-table"
import { DataTableFeatures } from "../../../components/table/data-table/data-table-features"
import { ReactNode, useMemo } from "react"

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
import {
  useProductCollectionPermissions,
  useProductVariantPermissions,
  useSalesChannelPermissions,
} from "../../use-resource-permissions"

const columnHelper = createColumnHelper<
  DataTableFeatures,
  HttpTypes.AdminProduct
>()

export type ProductTableColumnDef = {
  id: string
  header: () => ReactNode
  cell: (context: { row: { original: HttpTypes.AdminProduct } }) => ReactNode
}

type ProductTableCellContext = Parameters<ProductTableColumnDef["cell"]>[0]

export const useProductTableColumnDefs = () => {
  const { canRead: canReadSalesChannels } = useSalesChannelPermissions()
  const { canRead: canReadVariants } = useProductVariantPermissions()
  const { canRead: canReadCollections } = useProductCollectionPermissions()

  return useMemo<ProductTableColumnDef[]>(
    () => [
      {
        id: "product",
        header: () => <ProductHeader />,
        cell: ({ row }: ProductTableCellContext) => <ProductCell product={row.original} />,
      },
      ...(canReadCollections
        ? [
            {
              id: "collection",
              header: () => <CollectionHeader />,
              cell: ({ row }: ProductTableCellContext) => (
                <CollectionCell collection={row.original.collection} />
              ),
            },
          ]
        : []),
      ...(canReadSalesChannels
        ? [
            {
              id: "sales_channels",
              header: () => <SalesChannelHeader />,
              cell: ({ row }: ProductTableCellContext) => (
                <SalesChannelsCell
                  salesChannels={row.original.sales_channels}
                />
              ),
            },
          ]
        : []),
      ...(canReadVariants
        ? [
            {
              id: "variants",
              header: () => <VariantHeader />,
              cell: ({ row }: ProductTableCellContext) => (
                <VariantCell variants={row.original.variants} />
              ),
            },
          ]
        : []),
      {
        id: "status",
        header: () => <ProductStatusHeader />,
        cell: ({ row }: ProductTableCellContext) => <ProductStatusCell status={row.original.status} />,
      },
    ],
    [canReadCollections, canReadSalesChannels, canReadVariants]
  )
}

export const useProductTableColumns = () => {
  const columns = useProductTableColumnDefs()

  return useMemo(
    () => columns.map((column) => columnHelper.display(column)),
    [columns]
  )
}

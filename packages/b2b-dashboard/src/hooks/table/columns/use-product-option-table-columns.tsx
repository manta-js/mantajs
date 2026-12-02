import type { DataTableColumnDef } from "@medusajs/ui"
import { useMemo } from "react"
import { useTranslation } from "react-i18next"
import { TextCell } from "../../../components/table/table-cells/common/text-cell"
import { HttpTypes } from "@medusajs/types"
import { Badge } from "@medusajs/ui"


export const useProductOptionTableColumns = (): DataTableColumnDef<HttpTypes.AdminProductOption, any>[] => {
  const { t } = useTranslation()

  return useMemo<DataTableColumnDef<HttpTypes.AdminProductOption, any>[]>(
    () => [
      { accessorKey: "title",
        header: t("fields.title"),
        cell: ({ getValue }) => <TextCell text={getValue()} />,
      },
      { accessorKey: "values",
        header: t("fields.values"),
        cell: ({ getValue }) => {
          const values = getValue()
          const count = values?.length || 0
          const displayText =
            count > 0
              ? t(`general.${count === 1 ? "values_one" : "values_other"}`, {
                  count,
                })
              : "-"

          return <TextCell text={displayText} />
        },
      },
      { accessorKey: "is_exclusive",
        header: t("fields.status"),
        cell: ({ getValue }) => {
          const isExclusive = getValue()
          return (
            <Badge size="xsmall" color={isExclusive ? "grey" : "blue"}>
              {t(`general.${isExclusive ? "exclusive" : "global"}`)}
            </Badge>
          )
        },
      },
    ],
    [t]
  )
}

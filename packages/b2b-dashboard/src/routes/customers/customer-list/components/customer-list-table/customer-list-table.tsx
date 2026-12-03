import { useCommerceSpace } from "../../../../../providers/commerce-space-provider"
import { BuyerCompaniesCell } from "../../../../b2b/buyers/buyer-companies"
import { Button, Container, Heading } from "@medusajs/ui"
import { keepPreviousData } from "@tanstack/react-query"
import { createColumnHelper } from "@tanstack/react-table"
import { DataTableFeatures } from "../../../../../components/table/data-table/data-table-features"
import { useMemo } from "react"
import { useTranslation } from "react-i18next"
import { Link, useLocation } from "react-router-dom"

import { HttpTypes } from "@medusajs/types"
import { PermissionGuard } from "../../../../../components/common/permission-guard"
import { _DataTable } from "../../../../../components/table/data-table"
import { useCustomers } from "../../../../../hooks/api/customers"
import { useCustomerTableColumns } from "../../../../../hooks/table/columns/use-customer-table-columns"
import { useCustomerTableFilters } from "../../../../../hooks/table/filters/use-customer-table-filters"
import { useCustomerTableQuery } from "../../../../../hooks/table/query/use-customer-table-query"
import { useDataTable } from "../../../../../hooks/use-data-table"
import { CustomerActions } from "./customer-list-table-actions"

const PAGE_SIZE = 20

export const CustomerListTable = () => {
  const { space } = useCommerceSpace()
  const isB2B = space === "b2b"
  const { t } = useTranslation()
  const location = useLocation()

  const { searchParams, raw } = useCustomerTableQuery({ pageSize: PAGE_SIZE })
  const { customers, count, isLoading, isError, error } = useCustomers(
    {
      ...searchParams,
    },
    {
      placeholderData: keepPreviousData,
    }
  )

  const filters = useCustomerTableFilters()
  const columns = useColumns()

  const { table } = useDataTable({
    data: customers ?? [],
    columns,
    count,
    enablePagination: true,
    getRowId: (row) => row.id,
    pageSize: PAGE_SIZE,
  })

  if (isError) {
    throw error
  }

  return (
    <Container className="divide-y p-0">
      <div className="flex items-center justify-between px-6 py-4">
        <Heading>{isB2B ? t("b2b.menu.buyers") : t("customers.domain")}</Heading>
        {!isB2B && (
        <div className="flex items-center gap-x-2">
          <Button size="small" variant="secondary" asChild>
            <Link to={`export${location.search}`}>{t("actions.export")}</Link>
          </Button>
          <PermissionGuard resource="customer" operation="create">
            <Link to="/customers/create">
              <Button size="small" variant="secondary">
                {t("actions.create")}
              </Button>
            </Link>
          </PermissionGuard>
        </div>
        )}
      </div>
      <_DataTable
        table={table}
        columns={columns}
        pageSize={PAGE_SIZE}
        count={count}
        filters={filters}
        orderBy={[
          { key: "email", label: t("fields.email") },
          { key: "first_name", label: t("fields.firstName") },
          { key: "last_name", label: t("fields.lastName") },
          { key: "has_account", label: t("customers.hasAccount") },
          { key: "created_at", label: t("fields.createdAt") },
          { key: "updated_at", label: t("fields.updatedAt") },
        ]}
        isLoading={isLoading}
        navigateTo={(row) => row.original.id}
        search
        queryObject={raw}
        noRecords={{
          message: t("customers.list.noRecordsMessage"),
        }}
      />
    </Container>
  )
}

const columnHelper = createColumnHelper<
  DataTableFeatures,
  HttpTypes.AdminCustomer
>()

const useColumns = () => {
  const { t } = useTranslation()
  const { space } = useCommerceSpace()
  const columns = useCustomerTableColumns()

  return useMemo(
    () => [
      ...columns,
      ...(space === "b2b" ? [columnHelper.display({ id: "b2b_companies", header: t("b2b.buyers.companies"), cell: ({ row }) => <BuyerCompaniesCell customer={row.original} /> })] : []),
      columnHelper.display({
        id: "actions",
        cell: ({ row }) => <CustomerActions customer={row.original} />,
      }),
    ],
    [columns, space, t]
  )
}

/** Build-time Admin composition. The creator removes optional adapters when
 * their package is omitted; browser code never probes for a missing package. */
export const dashboardIntegrations = {
  orderPaymentsAdapter: "./integrations/admin/bank-transfer-payments.tsx",
}

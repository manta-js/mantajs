// Merchant RBAC resource guarding /admin/company-credits*.
declare module "@medusajs/types" {
  interface PolicyResourceRegistry {
    company_credit_account: "company_credit_account";
  }
}

export {};

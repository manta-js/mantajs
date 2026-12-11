import { Module } from "@medusajs/framework/utils";
import CompanyCreditModuleService from "./service";

export const COMPANY_CREDIT_MODULE = "companyCredit";

export default Module(COMPANY_CREDIT_MODULE, {
  service: CompanyCreditModuleService,
});

export type { default as CompanyCreditModuleService } from "./service";

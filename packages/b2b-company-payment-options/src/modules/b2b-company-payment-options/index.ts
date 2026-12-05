import { Module } from "@medusajs/framework/utils";
import CompanyPaymentOptionsService from "./service";
export const COMPANY_PAYMENT_OPTIONS = "b2b_company_payment_options";
export default Module(COMPANY_PAYMENT_OPTIONS, {
  service: CompanyPaymentOptionsService,
});

import { Module } from "@medusajs/framework/utils";
import SalesRepresentativeService from "./service";
export const SALES_REPRESENTATIVE_MODULE = "sales_representative";
export default Module(SALES_REPRESENTATIVE_MODULE, {
  service: SalesRepresentativeService,
});

import { Module } from "@medusajs/framework/utils";
import PurchaseRulesService from "./service";
export const PURCHASE_RULES_MODULE = "purchase_rules";
export default Module(PURCHASE_RULES_MODULE, { service: PurchaseRulesService });

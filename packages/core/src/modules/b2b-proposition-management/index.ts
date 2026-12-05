import { Module } from "@medusajs/framework/utils";
import PropositionManagementService from "./service";
export const B2B_PROPOSITION_MANAGEMENT = "b2b_proposition_management";
export default Module(B2B_PROPOSITION_MANAGEMENT, {
  service: PropositionManagementService,
});

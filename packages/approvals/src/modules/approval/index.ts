import { Module } from "@medusajs/framework/utils";
import ApprovalModuleService from "./service";
export const APPROVAL_MODULE="approval";
export default Module(APPROVAL_MODULE,{service:ApprovalModuleService});
export type { default as ApprovalModuleService } from "./service";

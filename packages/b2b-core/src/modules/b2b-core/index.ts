import { Module } from "@medusajs/framework/utils";
import B2BCoreService from "./service";
export const B2B_CORE = "b2b_core";
export default Module(B2B_CORE, { service: B2BCoreService });

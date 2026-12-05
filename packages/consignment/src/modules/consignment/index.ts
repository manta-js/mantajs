import { Module } from "@medusajs/framework/utils";
import ConsignmentService from "./service";
export const CONSIGNMENT_MODULE = "consignment";
export default Module(CONSIGNMENT_MODULE, { service: ConsignmentService });

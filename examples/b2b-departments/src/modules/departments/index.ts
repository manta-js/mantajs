import { Module } from "@medusajs/framework/utils";
import DepartmentService from "./service";
export default Module("demo_departments", { service: DepartmentService });

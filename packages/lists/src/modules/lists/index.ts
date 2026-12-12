import { Module } from "@medusajs/framework/utils";
import ListsService from "./service";
export const LISTS_MODULE = "lists";
export default Module(LISTS_MODULE, { service: ListsService });

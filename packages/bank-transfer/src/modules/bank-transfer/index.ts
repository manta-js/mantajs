import { Module } from "@medusajs/framework/utils";
import BankTransferService from "./service";
export const BANK_TRANSFER = "bank_transfer";
export default Module(BANK_TRANSFER, { service: BankTransferService });

import { MedusaService } from "@medusajs/framework/utils";
import {
  BankTransferSetting,
  BankTransferProof,
  BankTransferSubmission,
  BankTransferReceipt,
  BankTransferIntent,
} from "./models";
export default class BankTransferService extends MedusaService({
  BankTransferSetting,
  BankTransferProof,
  BankTransferSubmission,
  BankTransferReceipt,
  BankTransferIntent,
}) {}

/** Public extension contract: `import ... from "@mantajs/core/extensions"`. */
export * from "./types";
export * from "./events";
export {
  B2BExtensionRegistry,
  B2B_RESERVED_CONTEXT_KEYS,
  registerB2BExtension,
} from "./registry";
export { createBankTransferAccess } from "./bank-transfer-access";

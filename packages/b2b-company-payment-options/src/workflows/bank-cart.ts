let bankAvailable = false;
try {
  require.resolve("@b2b/bank-transfer/workflows");
  bankAvailable = true;
} catch (error) {
  if ((error as NodeJS.ErrnoException).code !== "MODULE_NOT_FOUND") throw error;
}
if (bankAvailable) require("../lib/bank-cart-workflow");

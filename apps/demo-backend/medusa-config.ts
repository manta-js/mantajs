import path from "node:path";
import { defineConfig, loadEnv } from "@medusajs/framework/utils";
loadEnv(process.env.NODE_ENV || "development", process.cwd());
const db = new URL(
  process.env.DATABASE_URL || "postgres://localhost/medusa_b2b_demo",
);
if (
  !["localhost", "127.0.0.1"].includes(db.hostname) ||
  db.pathname !== "/medusa_b2b_demo"
)
  throw new Error("Demo requires a local medusa_b2b_demo database");
module.exports = defineConfig({
  projectConfig: {
    databaseUrl: db.toString(),
    // Local HTTP reference shop only; the distributable plugin never changes cookies.
    cookieOptions: { secure: false, sameSite: "lax", httpOnly: true },
    http: {
      storeCors: "http://127.0.0.1:8101,http://localhost:8101",
      adminCors:
        "http://127.0.0.1:9101,http://localhost:9101,http://127.0.0.1:8101,http://localhost:8101",
      authCors:
        "http://127.0.0.1:9101,http://localhost:9101,http://127.0.0.1:8101,http://localhost:8101",
      jwtSecret: process.env.JWT_SECRET!,
      cookieSecret: process.env.COOKIE_SECRET!,
    },
  },
  plugins: [
    { resolve: "@mantajs/core", options: {} },
    { resolve: "@b2b/bank-transfer", options: {} },
    { resolve: "@b2b/weight-shipping", options: {} },
    { resolve: "@b2b/company-payment-options", options: {} },
    { resolve: "@mantajs/quotation", options: {} },
    { resolve: "@mantajs/sales-proposals", options: {} },
  ],
  modules: [
    {
      resolve: "@medusajs/medusa/payment",
      options: {
        providers: [
          { resolve: "./src/providers/demo-payment", id: "demo", options: {} },
          {
            resolve: "@b2b/bank-transfer/providers/bank-transfer",
            id: "bank",
            options: {
              context_secret: process.env.JWT_SECRET,
              instructions:
                "Démonstration locale : virement fictif uniquement. Indiquer la référence de commande ; le marchand doit constater la réception avant de l’enregistrer.",
            },
          },
        ],
      },
    },
    {
      resolve: "@medusajs/medusa/tax",
      options: {
        providers: [
          {
            resolve: "./src/providers/demo-tax",
            options: {
              fixturePath:
                process.env.DEMO_FIXTURE_PATH ||
                path.join(process.cwd(), ".demo.json"),
            },
          },
        ],
      },
    },
    {
      resolve: "@medusajs/medusa/fulfillment",
      dependencies: ["query", "weight_shipping"],
      options: {
        providers: [
          { resolve: "@medusajs/medusa/fulfillment-manual", id: "manual" },
          {
            resolve: "@b2b/weight-shipping/providers/weight-shipping",
            id: "weight",
          },
        ],
      },
    },
  ],
});

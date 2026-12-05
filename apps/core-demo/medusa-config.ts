import { defineConfig, loadEnv } from "@medusajs/framework/utils";
loadEnv(process.env.NODE_ENV || "development", process.cwd());
const database = new URL(process.env.DATABASE_URL!);
if (
  !["localhost", "127.0.0.1"].includes(database.hostname) ||
  database.pathname !== "/medusa_b2b_core_demo"
)
  throw new Error(
    "Core demonstration requires its isolated synthetic local database",
  );
const origins = [
  "http://127.0.0.1:9102",
  "http://127.0.0.1:8201",
  process.env.DEMO_PUBLIC_URL,
]
  .filter(Boolean)
  .join(",");
module.exports = defineConfig({
  projectConfig: {
    databaseUrl: database.toString(),
    cookieOptions: { secure: false, sameSite: "lax", httpOnly: true },
    http: {
      storeCors: origins,
      adminCors: origins,
      authCors: origins,
      jwtSecret: process.env.JWT_SECRET!,
      cookieSecret: process.env.COOKIE_SECRET!,
    },
  },
  plugins: [{ resolve: "@mantajs/core", options: {} }],
  modules: [
    {
      resolve: "@medusajs/medusa/file",
      options: {
        providers: [
          {
            resolve: "@medusajs/medusa/file-local",
            id: "local",
            options: {
              backend_url: process.env.DEMO_PUBLIC_URL
                ? `${process.env.DEMO_PUBLIC_URL}/api/static`
                : "http://127.0.0.1:9102/static",
            },
          },
        ],
      },
    },
    ...(process.env.B2B_GUIDE_PROVIDERS === "true"
      ? [
          {
            resolve: "@medusajs/medusa/payment",
            options: {
              providers: [
                {
                  resolve: "./src/providers/guide-payment",
                  id: "guide",
                  options: {},
                },
              ],
            },
          },
          {
            resolve: "@medusajs/medusa/fulfillment",
            options: {
              providers: [
                {
                  resolve: "@medusajs/medusa/fulfillment-manual",
                  id: "manual",
                },
                { resolve: "./src/providers/guide-fulfillment", id: "guide" },
              ],
            },
          },
        ]
      : []),
  ],
});

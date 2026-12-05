import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { readFile } from "node:fs/promises";
import path from "node:path";
export async function GET(_req: MedusaRequest, res: MedusaResponse) {
  res.setHeader("Cache-Control", "private, no-store");
  try {
    const fixture = JSON.parse(
      await readFile(
        process.env.DEMO_FIXTURE_PATH || path.join(process.cwd(), ".demo.json"),
        "utf8",
      ),
    );
    const fields = [
      "publishable_key",
      "region_id",
      "sales_channel_id",
      "shipping_option_id",
      "product_id",
      "variant_id",
      "default_payment_provider_id",
      "weight_shipping_option_id",
      "shipping_profile_id",
      "extra_variant_id",
      "professional_channel_id",
      "rate_card_id",
      "promo_code",
      "campaign_id",
      "draft_id",
      "order_id",
      "price_list_id",
      "promotion_id",
    ];
    const config: Record<string, unknown> = Object.fromEntries(
      fields
        .filter((key) => typeof fixture?.[key] === "string")
        .map((key) => [key, fixture[key]]),
    );
    for (const key of ["proposition_demo", "bank_transfer_demo", "core_demo"])
      if (typeof fixture?.[key] === "boolean") config[key] = fixture[key];
    // These are explicitly public synthetic seed scenarios used by the local
    // recipe drivers. Their contents must remain demo data, never credentials.
    for (const key of [
      "proposition_demo",
      "bank_transfer_demo",
      "company_ids",
      "customer_ids",
      "variant_ids",
      "addresses",
      "payment_templates",
      "core_demo",
      "customers",
      "campaigns",
      "collections",
      "promotions",
      "regions",
    ]) {
      if (fixture?.[key] && typeof fixture[key] === "object")
        config[key] = fixture[key];
    }
    // Alice is the deliberately public synthetic demo account. Never reflect
    // merchant credentials or future private fields from the local fixture.
    if (fixture?.alice && typeof fixture.alice === "object") {
      config.alice = Object.fromEntries(
        ["email", "password"]
          .filter((key) => typeof fixture.alice[key] === "string")
          .map((key) => [key, fixture.alice[key]]),
      );
    }
    res.json(config);
  } catch {
    res.status(503).json({ message: "Run the local demo seed first." });
  }
}

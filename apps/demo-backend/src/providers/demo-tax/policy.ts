// Explicit synthetic test policy; not a general European VAT implementation.
export function demoTaxDecision(
  country: string,
  profile: any,
  proposition: boolean,
) {
  if (!proposition)
    return { rate: 0, code: "DEMO_NEUTRAL", name: "Neutral original demo" };
  if (country === "fr")
    return {
      rate: 20,
      code: "DEMO_FR_STANDARD",
      name: "TVA France — fixture 20%",
    };
  if (country === "de")
    return profile?.vat?.verified && profile.vat.country_code === "de"
      ? {
          rate: 0,
          code: "DEMO_INTRA_EU",
          name: "Exonération intracommunautaire — justificatifs fictifs",
        }
      : {
          rate: 20,
          code: "DEMO_VAT_UNVERIFIED",
          name: "TVA 20% — hypothèse fiscale de test sans TVA vérifiée",
        };
  if (country === "us") {
    if (!profile?.exports_verified?.includes("us"))
      throw new Error("Missing synthetic export evidence");
    return {
      rate: 0,
      code: "DEMO_EXPORT",
      name: "Export — justificatifs fictifs",
    };
  }
  throw new Error("Destination not covered by synthetic tax policy");
}

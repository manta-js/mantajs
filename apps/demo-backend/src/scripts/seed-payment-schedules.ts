import type { ExecArgs } from "@medusajs/framework/types";
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
export default async function seedPaymentSchedules({ container }: ExecArgs) {
  const db = new URL(process.env.DATABASE_URL!);
  if (
    !["localhost", "127.0.0.1"].includes(db.hostname) ||
    db.pathname != "/medusa_b2b_demo"
  )
    throw new Error("Only local demo database");
  const file =
      process.env.DEMO_FIXTURE_PATH || path.join(process.cwd(), ".demo.json"),
    f = JSON.parse(await readFile(file, "utf8")),
    svc: any = container.resolve("b2b_company_payment_options");
  const part = (
    code: string,
    share: number,
    event = "confirmation",
    days = 0,
    provider_id?: string,
  ) => ({
    code,
    share,
    due: { event, days },
    ...(provider_id ? { provider_id } : {}),
  });
  const terms: any[] = [
    {
      code: "card_2x",
      label: "Carte en deux fois",
      terms: {
        confirmation: "authorization",
        release: "paid",
        max_total: 1000,
        installments: [part("first", 1), part("second", 1, "confirmation", 30)],
      },
    },
    {
      code: "card_3x",
      label: "Carte en trois fois",
      terms: {
        confirmation: "authorization",
        release: "paid",
        installments: [
          part("first", 1),
          part("second", 1, "confirmation", 30),
          part("third", 1, "confirmation", 60),
        ],
      },
    },
    {
      code: "deposit_30",
      label: "Acompte30% puis solde avant expédition",
      terms: {
        confirmation: "authorization",
        release: "paid",
        installments: [part("deposit", 3), part("balance", 7, "shipment")],
      },
    },
    {
      code: "mixed_30",
      label: "Acompte carte30%, solde par virement",
      terms: {
        confirmation: "authorization",
        release: "paid",
        installments: [
          part("deposit", 3),
          part("balance", 7, "invoice", 30, "pp_demo-bank_demo"),
        ],
      },
    },
    {
      code: "net_30",
      label: "Virement à30jours de facture",
      terms: {
        confirmation: "commitment",
        release: "commitment",
        installments: [part("invoice", 1, "invoice", 30)],
      },
    },
    {
      code: "custom_4x",
      label: "Quatre échéances personnalisées",
      terms: {
        confirmation: "authorization",
        release: "paid",
        installments: [
          part("first", 2),
          part("second", 3, "confirmation", 15),
          part("third", 3, "confirmation", 30),
          part("fourth", 2, "confirmation", 60),
        ],
      },
    },
  ];
  const templates: Record<string, string> = {};
  for (const entry of terms) {
    let [t] = await svc.listPaymentTermTemplates(
      { code: entry.code },
      { take: 1, order: { version: "DESC" } },
    );
    if (!t)
      t = await svc.createPaymentTermTemplates({
        ...entry,
        version: 1,
        created_by: "synthetic-demo",
      });
    templates[entry.code] = t.id;
    entry.template_id = t.id;
    entry.terms = {
      ...entry.terms,
      template_id: t.id,
      template_version: t.version,
    };
  }
  const card = {
      code: "card",
      label: "Carte — simulation",
      provider_id: "pp_demo-card_demo",
      kind: "immediate",
    },
    bank = {
      code: "bank_transfer",
      label: "Virement — simulation",
      provider_id: "pp_demo-bank_demo",
      kind: "deferred",
      instructions: "Démonstration uniquement : aucun virement bancaire réel.",
    };
  for (const [name, id] of Object.entries(f.company_ids) as [
    string,
    string,
  ][]) {
    const [policy] = await svc.listCompanyPaymentPolicies({ company_id: id });
    const methods =
      name === "A"
        ? [
            card,
            bank,
            ...terms.map((t) => ({
              code: t.code,
              label: t.label,
              provider_id:
                t.code === "net_30" ? bank.provider_id : card.provider_id,
              kind: t.code === "net_30" ? "deferred" : "immediate",
              terms: t.terms,
            })),
          ]
        : [card];
    const version = (policy?.version || 0) + 1;
    if (policy)
      await svc.updateCompanyPaymentPolicies({
        id: policy.id,
        methods,
        version,
      });
    else
      await svc.createCompanyPaymentPolicies({
        company_id: id,
        methods,
        version,
      });
    await svc.createCompanyPaymentAgreements({
      company_id: id,
      version,
      methods,
      granted_by: "synthetic-demo",
    });
  }
  f.proposition_demo.payment_templates = templates;
  await writeFile(file, JSON.stringify(f, null, 2) + "\n");
  console.log(
    "Payment schedule fixtures: full/card/bank,2x,3x,30%deposit,mixed,net30,4custom; A granted all, B cardonly.",
  );
}

import { contexts, fixture, profile } from "../../../../lib/starter";
export async function GET(req: any, res: any) {
  const { companies, mode } = await contexts(req);
  res.setHeader("Cache-Control", "private, no-store");
  res.json({
    profile,
    companies: companies.filter((c) => c.approved),
    mode,
    region_id: fixture().region_id,
  });
}

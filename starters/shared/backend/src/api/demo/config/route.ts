import { fixture, profile } from "../../../lib/starter";
export async function GET(_req: any, res: any) {
  const f = fixture();
  res.setHeader("Cache-Control", "no-store");
  res.json({ ...f, starter: profile, core_demo: false });
}

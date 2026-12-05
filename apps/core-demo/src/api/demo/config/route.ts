import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { readFile } from "node:fs/promises";
import path from "node:path";
export async function GET(_req: MedusaRequest, res: MedusaResponse) {
  res.setHeader("Cache-Control", "private, no-store");
  try {
    res.json({
      core_demo: true,
      ...JSON.parse(
        await readFile(
          process.env.DEMO_FIXTURE_PATH ||
            path.join(process.cwd(), ".demo.json"),
          "utf8",
        ),
      ),
    });
  } catch {
    res.status(503).json({ message: "Run the local demo seed first." });
  }
}

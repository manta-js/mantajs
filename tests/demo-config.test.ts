import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdtemp, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { GET } from "../apps/demo-backend/src/api/demo/config/route";

test("public demo configuration retains public seed data and excludes unrelated credentials", async () => {
  const directory = await mkdtemp(path.join(tmpdir(), "manta-public-config-"));
  const file = path.join(directory, "fixture.json");
  const previous = process.env.DEMO_FIXTURE_PATH;
  let result: any;
  const fixture = {
    publishable_key: "pk_synthetic",
    region_id: "reg_demo",
    sales_channel_id: "sc_demo",
    proposition_demo: true,
    alice: {
      email: "alice@example.test",
      password: "SyntheticDemoOnly",
      admin_token: "do-not-expose",
    },
    merchant: { password: "do-not-expose" },
    secret_api_key: "do-not-expose",
    company_ids: { A: "bcomp_synthetic" },
    future_private_field: { value: "do-not-expose" },
  };
  try {
    for (const proposition_demo of [true, { cart_id: "cart_synthetic" }]) {
      await writeFile(file, JSON.stringify({ ...fixture, proposition_demo }), {
        mode: 0o600,
      });
      process.env.DEMO_FIXTURE_PATH = file;
      await GET(
        {} as any,
        {
          setHeader(name: string, value: string) {
            assert.equal(name, "Cache-Control");
            assert.equal(value, "private, no-store");
          },
          json(value: unknown) {
            result = value;
          },
          status() {
            throw new Error("Expected a successful demo configuration");
          },
        } as any,
      );
      assert.deepEqual(result, {
        publishable_key: "pk_synthetic",
        region_id: "reg_demo",
        sales_channel_id: "sc_demo",
        proposition_demo,
        company_ids: { A: "bcomp_synthetic" },
        alice: { email: "alice@example.test", password: "SyntheticDemoOnly" },
      });
    }
  } finally {
    if (previous === undefined) delete process.env.DEMO_FIXTURE_PATH;
    else process.env.DEMO_FIXTURE_PATH = previous;
    await rm(directory, { recursive: true });
  }
});

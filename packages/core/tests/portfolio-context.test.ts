import "reflect-metadata";
import assert from "node:assert/strict";
import test from "node:test";
import { GET } from "../src/api/admin/b2b/settings/commerce/route";

test("commerce exposes only whether the optional portfolio is installed", async () => {
  for (const installed of [false, true]) {
    const response = await GET({
      scope: {
        hasRegistration: (key: string) => key === "sales_representative" && installed,
        resolve: () => ({ commerce: { mode: "mixed" }, listCommerceSettings: async () => [] }),
      },
    } as any, { json: (body: unknown) => body } as any);
    assert.deepEqual((response as any).capabilities, { sales_representative: installed });
  }
});

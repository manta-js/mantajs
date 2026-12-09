import "reflect-metadata";
import { test } from "node:test";
import assert from "node:assert/strict";
import { POST as create } from "../src/api/admin/b2b/companies/route";
import { POST as update } from "../src/api/admin/b2b/companies/[company_id]/route";

function fixture(input: any) {
  let saved: any;
  const svc = {
    retrieveCompany: async () => ({ id: "A", metadata: { vat_number: "FR123", integration_reference: "keep" } }),
    createCompanyWithBilling: async (data: any) => { saved = data; return { id: "A", ...data }; },
    updateCompany: async (_id: string, data: any) => { saved = data; return { id: "A", ...data }; },
  };
  const req: any = { method: "POST", params: { company_id: "A" }, body: input, scope: { resolve: () => svc } };
  const res: any = { status() { return this; }, json(data: any) { return data; } };
  return { req, res, saved: () => saved };
}

test("Admin company creation validates and trims optional fiscal metadata", async () => {
  const f = fixture({ name: "Company", slug: "company", metadata: { vat_number: " FR123 ", integration_reference: "keep" } });
  await create(f.req, f.res);
  assert.deepEqual(f.saved().metadata, { vat_number: "FR123", integration_reference: "keep" });
});

test("omitted fiscal fields remain absent from Company edits and creation", async () => {
  const f = fixture({ name: "Renamed" });
  await update(f.req, f.res);
  assert.deepEqual(f.saved(), { name: "Renamed" });
  const c = fixture({ name: "Company", slug: "company" });
  await create(c.req, c.res);
  assert.equal(Object.hasOwn(c.saved(), "metadata"), false);
});

test("fiscal edits send a metadata patch without copying unrelated keys or changing currency/status", async () => {
  for (const vat of ["FR456", null, ""]) {
    const f = fixture({ metadata: { vat_number: vat } });
    await update(f.req, f.res);
    assert.deepEqual(f.saved(), { metadata: { vat_number: vat === "" ? null : vat } });
  }
});

test("Admin Company fiscal values reject oversized and non-string values before writes", async () => {
  for (const handler of [create, update]) {
    for (const vat of [42, {}, [], true, "X".repeat(51)]) {
      const f = fixture({ ...(handler === create ? { name: "Company", slug: "company" } : {}), metadata: { vat_number: vat } });
      await assert.rejects(handler(f.req, f.res));
      assert.equal(f.saved(), undefined);
    }
  }
});

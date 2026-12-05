import "reflect-metadata";
import assert from "node:assert/strict";
import { test } from "node:test";
import { asValue, createContainer } from "@medusajs/framework/awilix";
import { MedusaError } from "@medusajs/framework/utils";

// Audits may pin an unmodified source snapshot. Normal package execution uses its own guard.
const { salesPortfolioGuard } = require(
  process.env.SALES_GUARD_TEST_SOURCE ?? "../src/api/middlewares",
) as {salesPortfolioGuard:(req:any,res:any,next:()=>void)=>Promise<unknown>};

const actorId = "UserMiXeD";
const companyId = "CompanyMiXeD";
function fixture(path: string, method = "GET") {
  const seen = { buyers: 0, companies: [] as string[], documents: [] as string[], next: 0 };
  const core = {
    listCompanies: async (filters: any) => {
      const filter = filters.$and?.[0] ?? filters;
      if (filter.id) seen.companies.push(filter.id);
      return [{ id: companyId }];
    },
    listBuyers: async () => { seen.buyers++; return []; },
  };
  const scope = createContainer().register({
    sales_representative: asValue({
      getProfile: async () => ({ user_id: actorId, mode: "restricted", active: true }),
      // Transitional fixture supports the previous generated Core bridge too,
      // so the red isolates URL casing rather than a stale build artifact.
      portfolioPredicate: () => ({ sql: "true", bindings: [] }),
      anyRepresentativePredicate: () => ({ sql: "true", bindings: [] }),
      groupPredicate: () => ({ sql: "true", bindings: [] }),
      portfolioQuery: {
        portfolioPredicate: () => ({ sql: "true", bindings: [] }),
        anyRepresentativePredicate: () => ({ sql: "true", bindings: [] }),
        groupPredicate: () => ({ sql: "true", bindings: [] }),
      },
    }),
    b2b_core: asValue(core),
    manta_documents: asValue({ retrieveDocumentJob: async (id: string) => {
      seen.documents.push(id); return { id, owner_scope: `company:${companyId}` };
    }}),
  });
  const req: any = { originalUrl: path, method, query: {}, body: { customer_id: "OtherCustomer" },
    auth_context: { actor_type: "user", actor_id: actorId }, scope };
  const res: any = { setHeader: () => {}, json: () => {} };
  return { req, res, seen, run: () => salesPortfolioGuard(req, res, () => { seen.next++; }) };
}

for (const part of ["buyers", "BUYERS", "BuYeRs"]) {
  test(`arbitrary Customer attachment stays refused for static path casing ${part}`, async () => {
    const f = fixture(`/admin/b2b/companies/${companyId}/${part}`, "POST");
    await assert.rejects(f.run, (error: any) => error.type === MedusaError.Types.NOT_FOUND);
    assert.equal(f.seen.buyers, 1);
    assert.equal(f.seen.next, 0);
  });
}
for (const part of ["sales-representatives", "SALES-REPRESENTATIVES", "GROUPS", "CoMpAnY-GrOuPs"]) {
  test(`assignment mutations stay refused for static path casing ${part}`, async () => {
    const f = fixture(`/admin/b2b/companies/${companyId}/${part}`, "POST");
    await assert.rejects(f.run, (error: any) => error.type === MedusaError.Types.FORBIDDEN);
    assert.equal(f.seen.next, 0);
  });
}
test("reference VARIANTS casing keeps the safe projection and original resource identifiers", async () => {
  const f = fixture("/admin/products/ProductMiXeD/VARIANTS/VariantMiXeD");
  await f.run();assert.equal(f.seen.next, 1);
  assert.match(String(f.req.query.fields), /product_id/);
  assert.equal(f.req.originalUrl, "/admin/products/ProductMiXeD/VARIANTS/VariantMiXeD");
});
test("MANTA DOCUMENTS casing preserves the document identifier and Company scope", async () => {
  const f = fixture("/admin/MANTA/DOCUMENTS/DocumentMiXeD");
  await f.run();assert.equal(f.seen.next, 1);
  assert.deepEqual(f.seen.documents, ["DocumentMiXeD"]);
  assert.deepEqual(f.seen.companies, [companyId]);
});
test("normalization never folds native User or Company identifiers", async () => {
  const own = fixture(`/admin/B2B/SALES-REPRESENTATIVES/${actorId}`);await own.run();
  assert.equal(own.seen.next, 1);
  const company = fixture(`/admin/B2B/COMPANIES/${companyId}`);await company.run();
  assert.equal(company.seen.next, 1);assert.deepEqual(company.seen.companies, [companyId]);
});

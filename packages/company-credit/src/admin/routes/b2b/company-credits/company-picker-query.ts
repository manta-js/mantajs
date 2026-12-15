export type CompanyChoice = { id: string; name: string };
export type CompanyPage = { companies: CompanyChoice[]; count: number };
export function companySearchPath(query: string, offset: number): string {
  if (typeof query !== "string" || query.length > 200 || !Number.isInteger(offset) || offset < 0)
    throw new Error("Invalid Company search or page");
  return `/admin/b2b/companies?${new URLSearchParams({ q: query.trim(), limit: "5", offset: String(offset) })}`;
}
export function companyChoice(value: unknown): CompanyChoice {
  if (!value || typeof value !== "object") throw new Error("Company details are unavailable");
  const row = value as Record<string, unknown>;
  if (typeof row.id !== "string" || !row.id || typeof row.name !== "string" || !row.name.trim())
    throw new Error("Company details are unavailable");
  return { id: row.id, name: row.name };
}
export function parseCompanyPage(value: unknown): CompanyPage {
  if (!value || typeof value !== "object") throw new Error("Company search is unavailable");
  const result = value as Record<string, unknown>;
  if (!Array.isArray(result.companies) || result.companies.length > 5 || !Number.isInteger(result.count) || Number(result.count) < result.companies.length)
    throw new Error("Company search returned an invalid page");
  const companies = result.companies.map(companyChoice);
  if (new Set(companies.map(row => row.id)).size !== companies.length) throw new Error("Company search returned duplicate records");
  return { companies, count: Number(result.count) };
}
export function createCompanySearchLoader(fetcher: (path: string) => Promise<unknown>) {
  let generation = 0;
  return {
    cancel() { generation++; },
    async load(query: string, offset: number, receive: (page: CompanyPage) => void, failure: (error: unknown) => void) {
      const current = ++generation;
      try {
        const page = parseCompanyPage(await fetcher(companySearchPath(query, offset)));
        if (current === generation) receive(page);
      } catch (error) { if (current === generation) failure(error); }
    },
  };
}

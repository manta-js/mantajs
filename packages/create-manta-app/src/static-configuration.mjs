/** Emit the application's explicit composition. No runtime environment selects plugins. */
export function renderBackendConfig(source, {mode='mixed',composition='all'}={}) {
  if(!['b2b','mixed'].includes(mode)||!['core','all'].includes(composition))throw new Error('Invalid static composition');
  for(const marker of ['IMPORTS','OPTIONS','PLUGINS','MODULES'])if(!source.includes('BEGIN MANTA '+marker)||!source.includes('END MANTA '+marker))throw new Error('Starter config predates static composition; regenerate and qualify the template.');
  const all=composition==='all';
  const imports=all ? 'import { companyCreditExtension } from "@mantajs/company-credit/workflows"\nimport { bankTransferExtension } from "@mantajs/bank-transfer/lib/extension"\n' : '';
  const declarations=`const commerceMode: string = "${mode==='b2b'?'b2b_only':'mixed'}" as const\nconst optionsCore = { commerce: { mode: "${mode==='b2b'?'b2b_only':'mixed'}" as const }, extensions: [${all?'companyCreditExtension, bankTransferExtension':''}] }\n`;
  const plugins=['{ resolve: "@mantajs/core", options: optionsCore }',...(all?[
    '{ resolve: "@mantajs/quotation", options: {} }',
    '{ resolve: "@mantajs/sales-proposals", options: {} }',
    '{ resolve: "@mantajs/company-credit", options: {} }',
    '{ resolve: "@mantajs/lists", options: { personal_enabled: true, company_enabled: true, templates_enabled: true } }',
    '{ resolve: "@mantajs/sales-representative", options: {} }',
    '{ resolve: "@mantajs/bank-transfer", options: {} }',
    '{ resolve: "@mantajs/documents", options: { private_storage_verified: true, private_download_links: false } }',
  ]:[])];
  const modules=all ? `{
    resolve: "@mantajs/bank-transfer/modules/bank-transfer",
  }, {
    resolve: "@medusajs/medusa/payment",
    options: { providers: [{ resolve: "@mantajs/bank-transfer/providers/bank-transfer", id: "bank", options: { instructions: process.env.BANK_TRANSFER_INSTRUCTIONS } }] },
  }, ` : '';
  // Markers delimit only composition; database, HTTP, Redis, file/email are retained.
  return source.replace(/\/\/ BEGIN MANTA IMPORTS[\s\S]*?\/\/ END MANTA IMPORTS/, '// BEGIN MANTA IMPORTS\n'+imports+'// END MANTA IMPORTS')
    .replace(/\/\/ BEGIN MANTA OPTIONS[\s\S]*?\/\/ END MANTA OPTIONS/, '// BEGIN MANTA OPTIONS\n'+declarations+'// END MANTA OPTIONS')
    .replace(/\/\/ BEGIN MANTA PLUGINS[\s\S]*?\/\/ END MANTA PLUGINS/, '// BEGIN MANTA PLUGINS\n  plugins: [\n    '+plugins.join(',\n    ')+',\n  ],\n  // END MANTA PLUGINS')
    .replace(/\/\* BEGIN MANTA MODULES \*\/[\s\S]*?\/\* END MANTA MODULES \*\//, '/* BEGIN MANTA MODULES */ '+modules+'/* END MANTA MODULES */');
}

export function renderApplicationMiddlewares(documents) {
  return `import type { MiddlewareRoute } from "@medusajs/framework/http"\n\n/** Static application composition; rebuild after editing integrations. */\nexport function applicationMiddlewareRoutes(): MiddlewareRoute[] {\n${documents?'  return require("./demo-documents-middleware").demoDocumentMiddlewares':'  return []'}\n}\n`;
}

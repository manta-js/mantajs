/** Validate the same exact delimiters used for replacement, before any mutation. */
function compositionRanges(source) {
  const ranges=[];
  const tokens=[...source.matchAll(/\b(?:BEGIN|END) MANTA (?:IMPORTS|OPTIONS|PLUGINS|MODULES)\b/g)];
  if(tokens.length!==8)throw new Error('Invalid static composition markers: require one BEGIN and END per section.');
  for(const name of ['IMPORTS','OPTIONS','PLUGINS','MODULES']) {
    const markers=['BEGIN','END'].map(boundary=>{
      const expression=name==='MODULES'
        ? new RegExp('/\\* '+boundary+' MANTA '+name+' \\*/','g')
        : new RegExp('^[ \\t]*// '+boundary+' MANTA '+name+'[ \\t]*\\r?$','gm');
      const matches=[...source.matchAll(expression)];
      if(matches.length!==1)throw new Error('Invalid static composition markers: '+name+' requires its exact comment form once.');
      return matches[0];
    });
    const [begin,end]=markers;
    if(begin.index>=end.index)throw new Error('Invalid static composition markers: reversed '+name+' section.');
    ranges.push({name,start:begin.index,end:end.index+end[0].length});
  }
  ranges.sort((left,right)=>left.start-right.start);
  for(let index=1;index<ranges.length;index++)if(ranges[index].start<ranges[index-1].end)
    throw new Error('Invalid static composition markers: sections must not overlap or nest.');
  return ranges;
}

/** Emit the application's explicit composition. No runtime environment selects plugins. */
export function renderBackendConfig(source, {mode='mixed',composition='all'}={}) {
  if(!['b2b','mixed'].includes(mode)||!['core','all'].includes(composition))throw new Error('Invalid static composition');
  const ranges=compositionRanges(source);
  const all=composition==='all';
  const imports=all ? 'import { companyCreditExtension } from "@mantajs/company-credit/workflows"\nimport { bankTransferExtension } from "@mantajs/bank-transfer/lib/extension"\n' : '';
  const declarations=`const optionsCore = { commerce: { mode: "${mode==='b2b'?'b2b_only':'mixed'}" as const }, extensions: [${all?'companyCreditExtension, bankTransferExtension':''}] }\nconst commerceMode: string = optionsCore.commerce.mode\n`;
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
  const sections={
    IMPORTS: '// BEGIN MANTA IMPORTS\n'+imports+'// END MANTA IMPORTS',
    OPTIONS: '// BEGIN MANTA OPTIONS\n'+declarations+'// END MANTA OPTIONS',
    PLUGINS: '  // BEGIN MANTA PLUGINS\n  plugins: [\n    '+plugins.join(',\n    ')+',\n  ],\n  // END MANTA PLUGINS',
    MODULES: '/* BEGIN MANTA MODULES */ '+modules+'/* END MANTA MODULES */',
  };
  // Replace validated source ranges from right to left; no second matcher can
  // silently disagree with the preflight or leave an omitted provider behind.
  let result=source;
  for(const range of ranges.reverse())result=result.slice(0,range.start)+sections[range.name]+result.slice(range.end);
  return result;
}

export function renderApplicationMiddlewares(documents) {
  return `import type { MiddlewareRoute } from "@medusajs/framework/http"\n\n/** Static application composition; rebuild after editing integrations. */\nexport function applicationMiddlewareRoutes(): MiddlewareRoute[] {\n${documents?'  return require("./demo-documents-middleware").demoDocumentMiddlewares':'  return []'}\n}\n`;
}

export const storefrontPlugins = Object.freeze(['quotation','sales-proposals','company-credit','lists','sales-representative','bank-transfer','documents']);

/** Configure the starter through its typed Next adapter, preserving native options. */
export function renderStorefrontConfig(source, {mode='mixed',composition='all'}={}) {
  if(!['b2b','mixed'].includes(mode)||!['core','all'].includes(composition))throw new Error('Invalid static composition');
  const tokens=[...source.matchAll(/\b(?:BEGIN|END) MANTA CONFIG\b/g)];
  const begin=[...source.matchAll(/\/\* BEGIN MANTA CONFIG \*\//g)];
  const end=[...source.matchAll(/\/\* END MANTA CONFIG \*\//g)];
  if(tokens.length!==2||begin.length!==1||end.length!==1||begin[0].index>=end[0].index)
    throw new Error('Invalid Next composition: require one ordered /* BEGIN MANTA CONFIG */ and /* END MANTA CONFIG */. Regenerate the starter template.');
  const all=composition==='all';
  const manta={commerce:{mode:mode==='b2b'?'b2b_only':'mixed'},plugins:all?storefrontPlugins:[],...(all?{lists:{personal:true,company:true,templates:true}}:{})};
  const body='\n  manta: '+JSON.stringify(manta,null,2).replaceAll('\n','\n  ')+',\n  ';
  return source.slice(0,begin[0].index+begin[0][0].length)+body+source.slice(end[0].index);
}

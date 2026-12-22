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
export function renderBackendConfig(source, {mode='mixed',composition='core'}={}) {
  if(!['b2b','mixed'].includes(mode)||!['core','sales-desk'].includes(composition))throw new Error('Invalid static composition');
  const ranges=compositionRanges(source);
  const declarations=`const optionsCore = { commerce: { mode: "${mode==='b2b'?'b2b_only':'mixed'}" as const }, extensions: [] }\nconst commerceMode: string = optionsCore.commerce.mode\n`;
  const plugins=['{ resolve: "@mantajs/core", options: optionsCore }'];
  if(composition==='sales-desk')plugins.push('{ resolve: "@mantajs/sales-proposals", options: { merchant: true, quote: true, assistance: true, merchant_cart: false, changes: true } }');
  // Markers delimit only composition; database, HTTP, Redis, file/email are retained.
  const sections={
    IMPORTS: '// BEGIN MANTA IMPORTS\n// END MANTA IMPORTS',
    OPTIONS: '// BEGIN MANTA OPTIONS\n'+declarations+'// END MANTA OPTIONS',
    PLUGINS: '  // BEGIN MANTA PLUGINS\n  plugins: [\n    '+plugins.join(',\n    ')+',\n  ],\n  // END MANTA PLUGINS',
    MODULES: '/* BEGIN MANTA MODULES */ /* END MANTA MODULES */',
  };
  // Replace validated source ranges from right to left; no second matcher can
  // silently disagree with the preflight or leave an omitted provider behind.
  let result=source;
  for(const range of ranges.reverse())result=result.slice(0,range.start)+sections[range.name]+result.slice(range.end);
  return result;
}

export function renderApplicationMiddlewares() {
  return `import type { MiddlewareRoute } from "@medusajs/framework/http"\n\n/** Static application composition; rebuild after editing integrations. */\nexport function applicationMiddlewareRoutes(): MiddlewareRoute[] {\n  return []\n}\n`;
}

export const storefrontPlugins = Object.freeze([]);

/** Configure the starter through its typed Next adapter, preserving native options. */
export function renderStorefrontConfig(source, {mode='mixed',composition='core'}={}) {
  if(!['b2b','mixed'].includes(mode)||!['core','sales-desk'].includes(composition))throw new Error('Invalid static composition');
  const tokens=[...source.matchAll(/\b(?:BEGIN|END) MANTA CONFIG\b/g)];
  const begin=[...source.matchAll(/\/\* BEGIN MANTA CONFIG \*\//g)];
  const end=[...source.matchAll(/\/\* END MANTA CONFIG \*\//g)];
  if(tokens.length!==2||begin.length!==1||end.length!==1||begin[0].index>=end[0].index)
    throw new Error('Invalid Next composition: require one ordered /* BEGIN MANTA CONFIG */ and /* END MANTA CONFIG */. Regenerate the starter template.');
  const manta={commerce:{mode:mode==='b2b'?'b2b_only':'mixed'},plugins:composition==="sales-desk"?["sales-proposals"]:storefrontPlugins};
  const body='\n  manta: '+JSON.stringify(manta,null,2).replaceAll('\n','\n  ')+',\n  ';
  return source.slice(0,begin[0].index+begin[0][0].length)+body+source.slice(end[0].index);
}

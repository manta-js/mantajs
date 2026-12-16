import {installationFixture} from './installation-fixture.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,readFile,rm,cp} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {stripTypeScriptTypes} from 'node:module';
import {scaffold,planProject} from '../src/project.mjs';

const nextSource = `import {withManta} from "./scripts/manta-next-config.mjs"
export default withManta({
  poweredByHeader: false,
  images: { remotePatterns: [{hostname: "images.example.test"}] },
  /* BEGIN MANTA CONFIG */
  /* END MANTA CONFIG */
})
`;
async function fixture(t, source=nextSource) {
  const cwd=await mkdtemp(path.join(os.tmpdir(),'manta-next-'));
  t.after(()=>rm(cwd,{recursive:true,force:true}));
  const template=path.join(cwd,'template');
  await cp(new URL('../application/',import.meta.url),template,{recursive:true});
  await mkdir(path.join(template,'apps/storefront'),{recursive:true});
  await writeFile(path.join(template,'apps/storefront/package.json'),'{}');
  await writeFile(path.join(template,'apps/storefront/next.config.ts'),source);
  const packagesDir=await installationFixture(template,path.join(cwd,'archives'));
  return {cwd,template,packagesDir,name:'shop',mode:'mixed',composition:'core',database:'external',dbPort:5432,adminEmail:'admin@example.test',install:false};
}
function evaluate(source) {
  const body=stripTypeScriptTypes(source.replace(/^import .*\n/gm,'')).replace('export default','return');
  return new Function('withManta',body)(value=>value);
}
for (const mode of ['b2b','mixed']) for (const composition of [undefined,'core']) test(`CLI configures Next directly for ${mode}/${composition}`,async t=>{
  const options={...await fixture(t),mode,composition};
  const root=await scaffold(options);
  const source=await readFile(path.join(root,'apps/storefront/next.config.ts'),'utf8');
  const config=evaluate(source);
  assert.equal(config.manta?.commerce.mode,mode==='b2b'?'b2b_only':'mixed');
  assert.deepEqual(config.manta.plugins,[]);
  assert.equal(config.poweredByHeader,false);
  assert.equal(config.images.remotePatterns[0].hostname,'images.example.test');
  assert.doesNotMatch(source,/MANTA_COMMERCE_MODE|ENABLE_APPROVALS|storefront\.config/);
  await assert.rejects(readFile(path.join(root,'apps/storefront/storefront.config.mjs')),{code:'ENOENT'});
});
const malformed=[
  nextSource.replace('/* END MANTA CONFIG */',''),
  nextSource+'/* BEGIN MANTA CONFIG */ /* END MANTA CONFIG */',
  nextSource.replace('/* BEGIN MANTA CONFIG */','/* END MANTA CONFIG */').replace('/* END MANTA CONFIG */\n})','/* BEGIN MANTA CONFIG */\n})'),
  nextSource.replace('/* BEGIN MANTA CONFIG */','// BEGIN MANTA CONFIG'),
];
for (const [index,source] of malformed.entries()) test(`bad Next composition ${index} is refused before writing destination`,async t=>{
  const options=await fixture(t,source);
  await assert.rejects(planProject(options),/Next.*composition|composition.*Next|MANTA CONFIG/i);
  await assert.rejects(scaffold(options),/Next.*composition|composition.*Next|MANTA CONFIG/i);
  await assert.rejects(readFile(path.join(options.cwd,'shop/package.json')),{code:'ENOENT'});
});
test('a legacy second storefront config is refused instead of creating two authorities',async t=>{
  const options=await fixture(t);
  await writeFile(path.join(options.template,'apps/storefront/storefront.config.mjs'),'export default {}');
  await assert.rejects(planProject(options),/storefront\.config|legacy|second.*config/i);
});
test('backend-only generation does not require a Next config',async t=>{
  const options=await fixture(t);
  await rm(path.join(options.template,'apps/storefront/next.config.ts'));
  const root=await scaffold({...options,storefront:false});
  await assert.rejects(readFile(path.join(root,'apps/storefront/package.json')),{code:'ENOENT'});
});
test('scaffold emits the exact Next configuration validated by preflight',async t=>{
  const options=await fixture(t);
  const plan=await planProject(options);
  await writeFile(path.join(options.template,'apps/storefront/next.config.ts'),'invalid configuration changed after preflight');
  const root=await scaffold({...options,plan});
  const output=await readFile(path.join(root,'apps/storefront/next.config.ts'),'utf8');
  assert.equal(output,plan.frontendConfig);
  assert.equal(evaluate(output).manta.commerce.mode,'mixed');
});

import {selectedPlugins,profilesFor,stripeSettings} from './plugins.mjs';
import { execFileSync } from 'node:child_process';
import { isDeepStrictEqual } from 'node:util';
import { randomBytes, createHash } from 'node:crypto';
import { cp, lstat, mkdir, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { renderBackendConfig, renderApplicationMiddlewares, renderStorefrontConfig } from './static-configuration.mjs';
import {getBackendDirectory,getStorefrontDirectory} from './medusa/project-paths.mjs';
// Candidate versions only. Registry availability is checked before any project/DB write.
export const versions = {"core":"1.1.0-beta.9","dashboard":"1.1.0-beta.9"};
export function selectedVersions({composition='core'}={}) {
  const packages={...versions};
  for(const name of selectedPlugins(composition))packages[name]=versions.core;
  return packages;
}
export function bundleLocks(starter, composition='core') {
  const variants = profilesFor(composition);
  return variants.flatMap(profile => [true,false].map(storefront =>
    ({ filename: lockName({starter,storefront,composition:profile}), composition:profile, storefront })));
}
export function lockName(options) {
  selectedVersions(options);
  return `${options.starter??'manta'}${options.composition&&options.composition!=='core'?'-'+options.composition:''}${options.storefront===false?'-backend':''}.json`;
}
const dependencyFields=['dependencies','devDependencies','optionalDependencies','peerDependencies'];
export function assertNoExtensions(manifest) {
  for(const field of dependencyFields)for(const [name,value] of Object.entries(manifest[field]??{})){
    const aliased=typeof value==='string'&&value.match(/^npm:(@mantajs\/[^@]+)(?:@|$)/)?.[1];
    if(name.startsWith('@mantajs/')||aliased)throw new Error('Declare Manta packages only in the backend workspace.');
  }
}
export function coreBackendManifest(manifest,options) {
  for(const field of dependencyFields)for(const name of Object.keys(manifest[field]??{})){
    if(name.startsWith('@mantajs/'))delete manifest[field][name];
    else if(String(manifest[field][name]).startsWith('npm:@mantajs/'))throw new Error('Manta package aliases are unsupported.');
  }
  manifest.dependencies??={};
  for(const [name,version]of Object.entries(selectedVersions(options)))manifest.dependencies['@mantajs/'+name]=version;
  return manifest;
}
export { storefrontPlugins } from './static-configuration.mjs';
export const json = (value) => `${JSON.stringify(value,null,2)}\n`;
export function validate(options) {
  selectedVersions(options);
  if(!['manta','forge'].includes(options.starter??'manta'))throw new Error('Starter must be manta or forge.');
  if (!options.name || options.name.length>100 || !/^[a-z0-9][a-z0-9-]*$/.test(options.name)) throw new Error('Use a lowercase project name with letters, numbers and hyphens.');
  if (!['mixed','b2b'].includes(options.mode)) throw new Error('Mode must be b2b or mixed. Manta creates B2B commerce.');
  if (!['local','docker','external'].includes(options.database)) throw new Error('Database must be local, docker or external.');
  if (!Number.isInteger(options.dbPort) || options.dbPort<1024 || options.dbPort>65535 || [8000,9000].includes(options.dbPort)) throw new Error('Choose a database port from 1024 to 65535, other than 8000 or 9000.');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(options.adminEmail)) throw new Error('Provide a valid admin email.');
  if(options.dbName && !/^[a-zA-Z0-9_][a-zA-Z0-9_-]{0,62}$/.test(options.dbName))throw new Error('Database name must contain at most 63 letters, digits, underscores or hyphens.');
  if(options.redisPort!==undefined && (!Number.isInteger(options.redisPort)||options.redisPort<1024||options.redisPort>65535||[8000,9000,options.dbPort].includes(options.redisPort)))throw new Error('Choose a distinct Redis port from 1024 to 65535.');
  if(options.redisUrl){let url;try{url=new URL(options.redisUrl);}catch{throw new Error('Redis URL must use redis:// or rediss://.');}if(!['redis:','rediss:'].includes(url.protocol)||!url.hostname||url.hash||/[\r\n\0]/.test(options.redisUrl))throw new Error('Redis URL must use redis:// or rediss://.');options.redisUrl=url.href.replace(/[\\"']/g,char=>`%${char.charCodeAt(0).toString(16).toUpperCase()}`);}
  if (options.databaseUrl) {
    let url;
    try { url = new URL(options.databaseUrl); } catch { throw new Error('DATABASE_URL must be a PostgreSQL connection URL.'); }
    if (!['postgres:','postgresql:'].includes(url.protocol) || !url.hostname || url.pathname.length<2 || /[\r\n\0]/.test(options.databaseUrl)) throw new Error('DATABASE_URL must identify a PostgreSQL host and database.');
    options.databaseUrl=url.href.replace(/[\\"']/g,char=>`%${char.charCodeAt(0).toString(16).toUpperCase()}`);
  }
  if(options.database==='external' && !options.databaseUrl && options.install && !options.skipDb) throw new Error('Set DATABASE_URL for an existing dedicated database, or use --skip-db / --no-install.');
}
export async function assertNewDestination(dest) {
  try { await lstat(dest); } catch(e) { if(e.code==='ENOENT') return; throw e; }
  throw new Error('Destination already exists. Choose a new project directory.');
}
async function checkTree(dir,root=dir) {
  const entries=await readdir(dir,{withFileTypes:true});
  if(entries.some(entry=>entry.name==='gitignore')&&entries.some(entry=>entry.name==='.gitignore'))throw new Error('Starter contains duplicate gitignore files.');
  for(const entry of entries) {
    const target=path.join(dir,entry.name);
    if(dir===root && entry.name==='.git' && entry.isDirectory())continue;
    if(entry.isSymbolicLink()) throw new Error('Starter must not contain symbolic links.');
    if(['.harness','.quality-policy.json','quality-policy.json','.factory','.codex','.claude'].includes(entry.name.toLowerCase())) throw new Error('Internal tooling is not allowed in a starter template.');
    if(['.git','node_modules','.next','.medusa','.manta','.starter'].includes(entry.name) || (entry.name.startsWith('.env') && !['.env.example','.env.template'].includes(entry.name))) throw new Error('Starter contains runtime files; use a clean bundled starter.');
    if(entry.isDirectory()) await checkTree(target,root);
  }
}
export async function checkTemplate(template,{storefront=true}={}) {
  try {
    JSON.parse(await readFile(path.join(getBackendDirectory(template),'package.json'),'utf8'));
    for(const dir of [template,...(storefront?[getStorefrontDirectory(template)]:[])])assertNoExtensions(JSON.parse(await readFile(path.join(dir,'package.json'),'utf8')));
    await checkTree(template);
  } catch(e) {
    if(e.code==='ENOENT') throw new Error('Manta starter is missing. Use a bundled CLI archive or --template-dir /path/to/application-template.');
    throw e;
  }
}
export async function checkPackages(options) {
  if(!options.packagesDir) return;
  for(const [name,version] of Object.entries(selectedVersions(options))) {
    let stat;try{stat=await lstat(path.join(options.packagesDir,`mantajs-${name}-${version}.tgz`));}catch(error){if(error.code==='ENOENT')throw new Error(`Missing @mantajs/${name}@${version} archive in --packages-dir`);throw error;}
    if(!stat.isFile()) throw new Error('Local package archive must be a regular file.');
  }
}
export function validateFrontendReactGraph(lock,frontend,{storefront=true}={}) {
 if(storefront===false)return;
 const direct={...frontend.dependencies,...frontend.devDependencies};
 for(const name of ['react','react-dom','@types/react','@types/react-dom']) {
  if(direct[name]===undefined)continue;
  const pin=direct[name];
  const entries=Object.entries(lock.packages??{}).filter(([location])=>location.endsWith('node_modules/'+name));
  if(!/^\d+\.\d+\.\d+$/.test(pin)||entries.length!==1||entries[0][0]!==`node_modules/${name}`||entries[0][1].version!==pin)
   throw new Error(`Frontend ${name} requires one qualified root identity matching its exact pin ${pin}; regenerate and qualify the composition lock before creating the project.`);
 }
}
/** Static-composition locks require an explicit regenerated graph receipt. */
export function validateCompositionLock(lock, options) {
 if(lock.manta?.compositionSchema!==2)throw new Error('Starter lock predates static composition. Regenerate and qualify the composition lock before creating the project.');
 const selected=new Set(Object.keys(selectedVersions(options)).map(name=>'@mantajs/'+name));
 for(const [location,entry]of Object.entries(lock.packages??{})) {
  const pkg=location.match(/(?:^|\/)node_modules\/(@mantajs\/[^/]+)$/)?.[1];
  function check(name) {
   if(name?.startsWith('@mantajs/')&&!selected.has(name))throw new Error(`Starter lock contains omitted ${name}; regenerate and qualify the composition lock.`);
  }
  check(pkg);
  check(entry.name);
  for(const field of ['dependencies','devDependencies','optionalDependencies','peerDependencies']) {
   for(const [name,spec]of Object.entries(entry[field]??{})) {
    check(name);
    check(/^npm:(@mantajs\/[^@/]+)/.exec(spec)?.[1]);
   }
  }
 }
}
// A single qualified graph serves registry and local installs. Convert only
// the selected distribution references after checking the exact source archives.
async function installationLock(options,backend) {
 const filename=lockName(options);
 let lock;
 try {
  lock=JSON.parse(await readFile(path.join(options.template,'locks',filename),'utf8'));
 } catch(error) {
  if(error.code==='ENOENT')throw new Error(`Missing qualified starter lock ${filename}. Restore the matching starter before creating a project.`);
  throw error;
 }
 const selected=Object.entries(selectedVersions(options));
 const dependencies=lock.packages?.['apps/backend']?.dependencies;
 const expected={...backend.dependencies};
 for(const [name,version] of selected)expected['@mantajs/'+name]=`file:../../vendor/mantajs-${name}-${version}.tgz`;
 if(!isDeepStrictEqual(dependencies,expected))throw new Error('Starter lock does not match the selected backend dependencies.');
 validateCompositionLock(lock,options);
 const storefront=options.storefront!==false;
 const workspaces=storefront?['apps/backend','apps/storefront']:['apps/backend'];
 if(lock.lockfileVersion!==3||!isDeepStrictEqual(lock.packages['']?.workspaces,workspaces)||
    (storefront?lock.packages['apps/storefront']?.name!=='starter-'+(options.starter??'manta'):Object.hasOwn(lock.packages,'apps/storefront')))
  throw new Error(`Starter lock ${filename} does not match the selected workspaces.`);
 if(storefront)validateFrontendReactGraph(lock,JSON.parse(await readFile(path.join(getStorefrontDirectory(options.template),'package.json'),'utf8')));
 const locations=new Set(selected.map(([name])=>'node_modules/@mantajs/'+name));
 for(const [location,entry] of Object.entries(lock.packages)) {
  if(locations.has(location))continue;
  const duplicate=location.match(/(?:^|\/)node_modules\/(@mantajs\/[^/]+)$/)?.[1]??entry.name;
  if(duplicate?.startsWith('@mantajs/'))throw new Error(`Cannot verify ${duplicate} integrity at unexpected lock location ${location}.`);
  if(entry.resolved?.startsWith('file:'))throw new Error(`Unexpected local archive in starter lock at ${location}.`);
 }
 for(const [name,version] of selected) {
  const pkg='@mantajs/'+name,archive=`mantajs-${name}-${version}.tgz`;
  const entry=lock.packages['node_modules/'+pkg];
  if(entry?.version!==version||entry.resolved!=='file:vendor/'+archive||entry.link||(entry.name&&entry.name!==pkg))
   throw new Error(`Starter lock ${filename} must reference exactly ${pkg}@${version} from vendor/${archive}.`);
  const file=options.packagesDir?path.join(options.packagesDir,archive):new URL('../vendor/'+archive,import.meta.url);
  try {
   if(!(await lstat(file)).isFile())throw new Error(`Expected a regular ${pkg} archive.`);
  } catch(error) {
   if(error.code==='ENOENT')throw new Error(`Missing ${pkg}@${version} archive required by starter lock ${filename}.`);
   throw error;
  }
  const integrity='sha512-'+createHash('sha512').update(await readFile(file)).digest('base64');
  if(entry.integrity!==integrity)throw new Error(`${pkg}@${version} archive integrity does not match ${filename}. Regenerate and qualify the lock against these exact archives before creating the project.`);
  if(!options.packagesDir) {
   dependencies[pkg]=version;
   entry.resolved=`https://registry.npmjs.org/${pkg}/-/${name}-${version}.tgz`;
  }
  backend.dependencies[pkg]=dependencies[pkg];
 }
 return lock;
}
export async function planProject(options) {
 stripeSettings(options);
 const backendConfig=renderBackendConfig(await readFile(path.join(getBackendDirectory(options.template),'medusa-config.ts'),'utf8'),options);
 let frontendConfig;
 if(options.storefront!==false) {
  const directory=getStorefrontDirectory(options.template);
  try {await lstat(path.join(directory,'storefront.config.mjs'));throw new Error('Legacy storefront.config.mjs is not supported. Use the single manta key in next.config.ts and regenerate the starter template.');}
  catch(error) {if(error.code!=='ENOENT')throw error;}
  let source;
  try {source=await readFile(path.join(directory,'next.config.ts'),'utf8');}
  catch(error) {if(error.code==='ENOENT')throw new Error('Next composition requires next.config.ts with MANTA CONFIG markers. Regenerate the starter template.');throw error;}
  frontendConfig=renderStorefrontConfig(source,options);
 }
 const backend=JSON.parse(await readFile(path.join(getBackendDirectory(options.template),'package.json'),'utf8'));
 coreBackendManifest(backend,options);
 const releaseLock=await installationLock(options,backend);
 return{backend,releaseLock,backendConfig,frontendConfig};
}
async function restoreGitignores(dir) {
  for(const entry of await readdir(dir,{withFileTypes:true})) {
    const target=path.join(dir,entry.name);
    if(entry.isDirectory())await restoreGitignores(target);
    else if(entry.name==='gitignore') {
      try {await lstat(path.join(dir,'.gitignore'));throw new Error('Starter contains duplicate gitignore files.');}
      catch(error){if(error.code!=='ENOENT')throw error;}
      await rename(target,path.join(dir,'.gitignore'));
    }
  }
}
export async function scaffold(options) {
  validate(options);
  await checkTemplate(options.template,{storefront:options.storefront!==false});
  await checkPackages(options);
  // Validate both configurations before reserving a destination or doing DB work.
  const plan=options.plan??await planProject(options);
  const dest=path.resolve(options.cwd,options.name);
  await assertNewDestination(dest);
  await mkdir(dest,{mode:0o755}); // exclusive reservation, never overwrite another creator
  try {
    await cp(options.template,dest,{recursive:true,filter:source=>path.basename(source)!=='.git'});
    await rm(path.join(dest,'vendor'),{recursive:true,force:true});
    if(options.storefront===false)await rm(getStorefrontDirectory(dest),{recursive:true,force:true});
    await restoreGitignores(dest);
    await pruneApplicationIntegrations(dest, options);
    const root=JSON.parse(await readFile(path.join(dest,'package.json'),'utf8'));
    root.name=options.name;
    if(options.storefront===false)root.workspaces=root.workspaces.filter(workspace=>workspace!=='apps/storefront');
    root.scripts ||= {};
    root.scripts['docs:connect']='node scripts/connect-docs.mjs';
    await mkdir(path.join(dest,'scripts'),{recursive:true});
    await cp(new URL('../application/scripts/connect-docs.mjs',import.meta.url),path.join(dest,'scripts/connect-docs.mjs'));
    root.scripts.test='npm run test:starter --workspace apps/backend'+(options.storefront===false?'':' && npm test --workspace apps/storefront');
    await writeFile(path.join(dest,'package.json'),json(root));
    const backendPath=path.join(getBackendDirectory(dest),'package.json');
    const backend=plan.backend;
    if(options.packagesDir) {
      await mkdir(path.join(dest,'vendor'),{recursive:true});
      for(const [name,version] of Object.entries(selectedVersions(options))) {
        const filename=`mantajs-${name}-${version}.tgz`;
        await cp(path.join(options.packagesDir,filename),path.join(dest,'vendor',filename));
      }
    }
    await writeFile(backendPath,json(backend));
    const backendDirectory=getBackendDirectory(dest);
    // Emit the exact configuration validated before prerequisites or DB work.
    await writeFile(path.join(backendDirectory,'medusa-config.ts'),plan.backendConfig);
    await mkdir(path.join(backendDirectory,'src/lib'),{recursive:true});
    await writeFile(path.join(backendDirectory,'src/lib/application-middlewares.ts'),renderApplicationMiddlewares());
    if(options.storefront!==false)await writeFile(path.join(getStorefrontDirectory(dest),'next.config.ts'),plan.frontendConfig);
    if(options.storefront!==false){
      // Standalone themes default to B2C. Generated apps have a fixed mode.
      const testPath=path.join(getStorefrontDirectory(dest),'src/lib/server/config.test.ts');
      const test=await readFile(testPath,'utf8').catch(error=>{if(error.code!=='ENOENT')throw error});
      if(test)await writeFile(testPath,test.replace('defaults to B2C','uses the selected commerce mode')
        .replaceAll('mode: "b2c"', 'mode: '+JSON.stringify(options.mode)));
    }
    const releaseLock=plan.releaseLock;
    if(!isDeepStrictEqual(releaseLock.packages['apps/backend'].dependencies,backend.dependencies))throw new Error('Starter lock does not match the selected backend dependencies.');
    releaseLock.name=options.name;releaseLock.packages[''].name=options.name;
    releaseLock.packages[''].workspaces=root.workspaces;
    await writeFile(path.join(dest,'package-lock.json'),json(releaseLock));
    await rm(path.join(dest,'locks'),{recursive:true,force:true});
    const secret=()=>randomBytes(32).toString('hex');
    const postgresPassword=secret();
    const databaseUrl=options.database==='docker' ? `postgres://manta:${postgresPassword}@127.0.0.1:${options.dbPort}/manta` : options.databaseUrl||'';
    const env={DATABASE_URL:databaseUrl,JWT_SECRET:secret(),COOKIE_SECRET:secret(),PORT:'9000',FRONTEND_PORT:'8000',STARTER_BACKEND_URL:'http://localhost:9000',STARTER_STOREFRONT_URL:'http://localhost:8000',STORE_CORS:'http://localhost:8000',AUTH_CORS:'http://localhost:8000,http://localhost:9000',ADMIN_CORS:'http://localhost:9000'};
    if(options.storefront===false){delete env.FRONTEND_PORT;delete env.STARTER_STOREFRONT_URL;env.STORE_CORS='';env.AUTH_CORS='http://localhost:9000';}
    if(env.STARTER_STOREFRONT_URL){env.MANTA_INVITATION_ACCEPT_URL=new URL('/business-invitation',env.STARTER_STOREFRONT_URL).href;}
    Object.assign(env,stripeSettings(options));
    if(options.redisUrl)env.REDIS_URL=options.redisUrl;
    else if(options.database==='docker')env.REDIS_URL=`redis://127.0.0.1:${options.redisPort||6379}`;
    await writeFile(path.join(getBackendDirectory(dest),'.env'),Object.entries(env).map(([k,v])=>`${k}=${JSON.stringify(v)}`).join('\n')+'\n',{mode:0o600});
    await writeFile(path.join(dest,'manta.project.json'),json({schemaVersion:1,...(options.stripe?{stripe:true}:{}),mode:options.mode,adminEmail:options.adminEmail,database:options.database,starter:`starter-${options.starter??'manta'}`,composition:options.composition??'core',storefront:options.storefront!==false,release:'1.1.0-beta.9',databaseName:options.dbName||null}));
    if(options.database==='docker') {
      await writeFile(path.join(dest,'.env'),`MANTA_PROJECT_ID=manta-${options.name}-${randomBytes(4).toString('hex')}\nPOSTGRES_PASSWORD=${postgresPassword}\nPOSTGRES_PORT=${options.dbPort}\nREDIS_PORT=${options.redisPort||6379}\n`,{mode:0o600});
    } else await rm(path.join(dest,'compose.yaml'),{force:true});
    let ignore='';
    try { ignore=await readFile(path.join(dest,'.gitignore'),'utf8'); } catch(e) {if(e.code!=='ENOENT')throw e;}
    await writeFile(path.join(dest,'.gitignore'),ignore+'\n.env\n.env.*\n!.env.example\n!.env.template\nnode_modules/\n.next/\n.medusa/\n.starter/\n');
    return dest;
  } catch(e) { await rm(dest,{recursive:true,force:true}); throw e; }
}

export function checkGit() {
  try {
    const output=execFileSync('git',['--version'],{encoding:'utf8',stdio:['ignore','pipe','pipe']});
    const version=output.match(/git version (\d+)\.(\d+)/);
    if(!version||Number(version[1])<2||(Number(version[1])===2&&Number(version[2])<28))throw new Error('Unsupported Git version');
  } catch {throw new Error('Git >=2.28 is required before creating a database or project. Install or update Git and rerun the creator.');}
}
export function versionProject(dest) {
  try {
    execFileSync('git',['init','--quiet','--initial-branch=main'],{cwd:dest,stdio:'pipe'});
    execFileSync('git',['add','.'],{cwd:dest,stdio:'pipe'});
    // Global ignore rules must not drop the qualified graph from the first commit.
    execFileSync('git',['add','--force','--','package-lock.json'],{cwd:dest,stdio:'pipe'});
    execFileSync('git',['-c','commit.gpgsign=false','-c','user.name=Manta Creator','-c','user.email=creator@example.test','commit','--quiet','-m','Create Manta application'],{cwd:dest,stdio:'pipe'});
  } catch {
    throw new Error('Git initialization failed. Your database and project, including private apps/backend/.env, are preserved. In the generated project run: git init && git add . && git commit -m "Create Manta application". Then resume npm ci and npm run setup; do not recreate the database.');
  }
}

/** Composition boundary for application integrations whose package is omitted. */
export async function pruneApplicationIntegrations(project, options) {
  const backend = getBackendDirectory(project);
  selectedVersions(options);
  await rm(path.join(backend, 'integrations/admin/bank-transfer-payments.tsx'), { force: true });
  await rm(path.join(backend, 'integrations/admin/bank-transfer-payment-presentation.ts'), { force: true });
  await mkdir(backend, { recursive: true });
  await writeFile(path.join(backend, 'admin-composition.ts'), 'export const dashboardIntegrations = {}\n');

  const paths = [
    'tests/commerce-bridge-native-routing.test.mjs',
    'src/documents/demo-line-sheet.ts', 'src/documents/demo-packing-slip.ts',
    'src/lib/demo-documents.ts', 'src/lib/demo-documents-middleware.ts', 'src/lib/admin-order-documents.ts',
    'src/admin/widgets/order-documents.tsx',
    'src/admin/components/order-documents-summary.tsx', 'src/admin/components/order-documents-table.tsx',
    'src/api/store/b2b/documents',
    'src/api/store/b2b/orders/[order_id]/documents',
    'src/api/admin/orders/[order_id]/documents',
    'src/api/admin/b2b/orders/[order_id]/documents',
    'src/api/admin/b2b/orders/[order_id]/fulfillments/[fulfillment_id]/packing-slip',
    'src/api/admin/orders/[order_id]/fulfillments/[fulfillment_id]/packing-slip',
    'tests/demo-documents.test.mjs', 'tests/demo-documents-express.test.mjs', 'tests/demo-order-documents.test.mjs', 'tests/demo-admin-order-documents.test.mjs',
  ];
  for (const relativePath of paths) await rm(path.join(backend, relativePath), { recursive: true, force: true });
  // Core-only applications carry no plugin-specific host bridge or route.
  for(const [relative,transform] of [
    ['src/migration-scripts/initial-data-seed.ts',source=>source
      .replace('const demoPaymentProviders = ["pp_system_default"];',options.stripe?'const demoPaymentProviders = process.env.STRIPE_API_KEY ? ["pp_system_default", "pp_stripe_stripe"] : ["pp_system_default"];':'const demoPaymentProviders = ["pp_system_default"];')
      .replace(/^  const registeredProviders = .*\n/m,'')
      .replace(/^  if \(registeredProviders\.some.*\n    demoPaymentProviders\.push.*\n/m,'')],
    ['src/lib/addon-capabilities.ts',source=>{
      const start=source.indexOf('  if (bankBase.installed) {');
      const end=source.indexOf('  // Documents is generic:');
      if(start<0||end<=start)return source;
      return source.slice(0,start)
        .replace(/^type Load = .*\n/m,'')
        .replace(/^  load: Load = .*\n/m,'')
        .replace('let bankTransfer =','const bankTransfer =')
        +'  if (bankBase.installed) throw new Error("Unexpected payment extension in Core");\n'
        +source.slice(end);
    }],
    ['tests/addon-capabilities.test.mjs',source=>source.replace(
      /test\("Bank requires actual native configuration[\s\S]*?(?=test\("registered module)/,
      `test("Core rejects an unexpected payment extension",async()=>{
  await assert.rejects(addonCapabilities(fixture(["bank_transfer"],[{id:"bank-transfer",feature:{key:"bank-transfer"}}])),/Unexpected payment extension/);
});\n`)],
    ['tests/runtime-commerce-policy.test.mjs',source=>source
      .replace(/^import .*registerBankTransferAccess.*\n/m,'')
      .replace(',"registerBankTransferAccess"','')
      .replace(',registerBankTransferAccess,',',')],
    ['src/api/middlewares.ts',source=>{
      source=source.replace(/^import .*registerDocumentCommerceBridge.*\n/m,'').replace(/^import .*registerBankTransferBridge.*\n/m,'');
      const start=source.indexOf('    ...["/admin/manta/documents"');
      const end=source.indexOf('    {\n      matcher: /^\\/admin\\/workflows-executions');
      if(start!==-1&&end>start)source=source.slice(0,start)+source.slice(end);
      return source;
    }],
    ['src/api/middlewares/commerce-policy.ts',source=>{
      source=source.replace(/^import .*registerBankTransferAccess.*\n/m,'');
      const start=source.indexOf('  registerBankTransferAccess('),end=source.indexOf('  const { readCommerceSettings }');
      return start===-1?source:source.slice(0,start)+source.slice(end);
    }],
  ]) {
    const target=path.join(backend,relative);
    try {await writeFile(target,transform(await readFile(target,'utf8')));}catch(error){if(error.code!=='ENOENT')throw error;}
  }
  async function pruneBridges(directory) {
    let entries;try{entries=await readdir(directory,{withFileTypes:true});}catch(error){if(error.code==='ENOENT')return;throw error;}
    for(const entry of entries){
      const target=path.join(directory,entry.name);
      if(entry.isDirectory())await pruneBridges(target);
      else if(/bank-transfer|document-commerce/.test(entry.name))await rm(target);
    }
  }
  await pruneBridges(path.join(backend,'src'));
  // Keep the shared seed guard imported by the independent company pricing seed.
  const guard=path.join(backend,'src/lib/demo-commerce-seed.ts');
  try {
    const source=await readFile(guard,'utf8');
    const end=source.indexOf('export type SeedRow');
    if(end>=0)await writeFile(guard,source.slice(0,end));
  }catch(error){if(error.code!=='ENOENT')throw error;}
  const commerceSeed=path.join(backend,'src/lib/demo-commerce-seed-runtime.ts');
  try {await lstat(commerceSeed);await writeFile(commerceSeed,
    'export async function seedDemoCommerceRuntime(_container: unknown, _input: unknown) {\n  return { schema_version: 1, fixture: "manta-demo-commerce-v1", bank: null, rules: [], credit: null }\n}\n');}catch(error){if(error.code!=='ENOENT')throw error;}
  for(const name of ['demo-commerce-seed-runtime.test.mjs','demo-commerce-seed.test.mjs'])await rm(path.join(backend,'tests',name),{force:true});
  // Product tests for omitted host integrations are omitted with their source.
  let tests=[];try{tests=await readdir(path.join(backend,'tests'));}catch(error){if(error.code!=='ENOENT')throw error;}
  for(const name of tests)if(/bank-transfer|document-commerce/.test(name))await rm(path.join(backend,'tests',name));
  // The middleware manifest is generated after pruning by scaffold. Standalone
  // pruning also leaves a valid integration boundary for existing consumers.
  const manifest=path.join(backend,'src/lib/application-middlewares.ts');
  try { await lstat(manifest); await writeFile(manifest,renderApplicationMiddlewares()); } catch(error) {if(error.code!=='ENOENT')throw error;}

}

import {compositionFor, selectedPlugins} from './plugins.mjs';
import {connectDocumentationCli} from '../application/scripts/connect-docs.mjs';
import {parseArgs} from 'node:util';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import {assertNewDestination,validate} from './project.mjs';
import {collect} from './prompts.mjs';
import {MantaProjectCreator} from './manta-project-creator.mjs';
const version='1.1.0-beta.9.1';
const help=`create-manta-app ${version}

Create your complete Manta B2B commerce application.
Usage: create-manta-app [project-name] [options]
       create-manta-app connect-docs --client codex|claude|cursor [--manta-only]

  --mode b2b|mixed     B2B only (default) or B2B + B2C
  --starter manta|forge  Storefront source (default manta)
  --composition core|sales-proposals|approvals|sales-proposals,approvals
                                  Select B2B plugins (default: both)
  --stripe                        Prepare Stripe test mode (default)
  --no-stripe                     Use default or cloud-managed payment providers
  --storefront        Include the selected storefront (default)
  --no-storefront     Backend and merchant Admin only
  --admin-email EMAIL Merchant account email (default admin@example.test)
  --database local|external|docker  PostgreSQL source (default local)
  --db-host HOST      Local PostgreSQL host (default 127.0.0.1)
  --db-port PORT      Local PostgreSQL port (5432; Docker 5433)
  --db-user USER      Local PostgreSQL user (default postgres)
  --db-name NAME      Name of the new local project database
  --redis-url URL     Optional existing Redis URL (prefer REDIS_URL env)
  --redis-port PORT   Docker Redis host port (default 6379)
  --no-install        Generate without network, database access or processes
  --skip-db           Install dependencies; defer database setup
  --no-start          Initialize without starting development servers
  --no-browser        Start servers without opening browser tabs
  --template-dir PATH Local clean application integration template
  --packages-dir PATH Exact local selected package candidate archives
  --dry-run           Plan only, without writes, network or processes
  --yes               Use supplied values/defaults without questions
  --help / --version

Use DATABASE_URL with --database external; PGPASSWORD for local authentication.
Manta Core 1.1.0-beta.9 / Dashboard 1.1.0-beta.9 are checked before project/database creation.
Use --packages-dir for exact local package archives.
Every project requires a matching starter lock. Dependencies are installed with npm ci.
The creator requires Node >=22.23.4, npm and Git >=2.28.
Generated applications use Node 24.x.
Docker mode supplies PostgreSQL and Redis; the applications run with Node.
`;
export async function main(args=process.argv.slice(2)){
  if(args[0]==='connect-docs')return connectDocumentationCli(args.slice(1));
  let parsed;
  try{parsed=parseArgs({args,allowPositionals:true,strict:true,options:{help:{type:'boolean'},version:{type:'boolean'},mode:{type:'string'},starter:{type:'string'},composition:{type:'string'},stripe:{type:'boolean'},'no-stripe':{type:'boolean'},database:{type:'string'},'admin-email':{type:'string'},'db-host':{type:'string'},'db-port':{type:'string'},'db-user':{type:'string'},'db-name':{type:'string'},'redis-url':{type:'string'},'redis-port':{type:'string'},'template-dir':{type:'string'},'packages-dir':{type:'string'},storefront:{type:'boolean'},'no-storefront':{type:'boolean'},'no-install':{type:'boolean'},'skip-db':{type:'boolean'},'no-start':{type:'boolean'},'no-browser':{type:'boolean'},'dry-run':{type:'boolean'},yes:{type:'boolean'}}});}
  catch{throw new Error('Invalid options. Use --help.');}
  const {values:v,positionals}=parsed;
  if(v.help){console.log(help);return;}if(v.version){console.log(version);return;}
  if(positionals.length>1)throw new Error('Provide one project name.');
  if(process.platform==='win32')throw new Error('Use Linux, macOS or WSL for this preview.');
  const [major,minor,patch]=process.versions.node.split('.').map(Number);
  if(major<22||(major===22&&(minor<23||minor===23&&patch<4)))throw new Error('Node >=22.23.4 is required.');
  if(v.storefront&&v['no-storefront'])throw new Error('Choose --storefront or --no-storefront, not both.');
  const database=v.database||(process.env.DATABASE_URL?'external':'local');
  let o={name:positionals[0],mode:v.mode||'b2b',starter:v.starter||'manta',composition:v.composition??'sales-proposals,approvals',storefront:!v['no-storefront'],database,adminEmail:v['admin-email']||'admin@example.test',dbHost:v['db-host']||'127.0.0.1',dbUser:v['db-user']||'postgres',dbName:v['db-name'],dbPort:Number(v['db-port']||(database==='docker'?5433:5432)),redisPort:Number(v['redis-port']||6379),databaseUrl:process.env.DATABASE_URL||'',redisUrl:v['redis-url']||process.env.REDIS_URL||'',cwd:process.cwd(),install:!v['no-install'],skipDb:Boolean(v['skip-db']),noStart:Boolean(v['no-start']),noBrowser:Boolean(v['no-browser']),interactive:!v.yes&&Boolean(process.stdin.isTTY),template:path.resolve(v['template-dir']||fileURLToPath(new URL(v.starter==='forge'?'../templates/application-forge':'../templates/application',import.meta.url))),packagesDir:v['packages-dir']?path.resolve(v['packages-dir']):null};
  if(v.stripe&&v['no-stripe'])throw new Error('Choose --stripe or --no-stripe.')
  o.stripe=!v['no-stripe']
  if(o.composition!=='core'&&o.composition!=='sales-desk')o.composition=compositionFor(o.composition.split(','))
  if(o.interactive&&!v['dry-run'])o=await collect(o,v);
  if(!v['template-dir'])o.template=fileURLToPath(new URL(o.starter==='forge'?'../templates/application-forge':'../templates/application',import.meta.url));
  if(!v['db-port'])o.dbPort=o.database==='docker'?5433:5432;
  if(o.database!=='external')o.databaseUrl='';
  if(o.database==='docker'&&!v['redis-url'])o.redisUrl='';
  if(v['db-name']&&o.database!=='local')throw new Error('--db-name applies only to a new local PostgreSQL database.');
  o.dbName=o.database==='local'?(o.dbName||`manta_${(o.name||'').replaceAll('-','_')}`.slice(0,63)):o.database==='docker'?'manta':undefined;
  validate(o);
  if(o.database==='external'&&o.databaseUrl)o.dbName=new URL(o.databaseUrl).pathname.slice(1);
  if(o.install&&!o.skipDb&&process.env.NODE_ENV==='production')throw new Error('Demo setup is unavailable in production.');
  await assertNewDestination(path.resolve(o.cwd,o.name));
  console.log(`\nWelcome to Manta\nProject: ${o.name}\nCommerce: ${o.mode==='b2b'?'B2B only':'B2B + B2C'}\nStorefront: ${o.storefront?(o.starter==='forge'?'Forge':'Manta'):'not installed'}\nDashboard + Core: included${selectedPlugins(o.composition).map(id=>id==='approvals'?' + Approvals':' + Sales Proposal').join('')}\nMedusa plugins: ${o.stripe?'Stripe (test mode)':'No additional providers'}\nPostgreSQL: ${o.database}\nMerchant: ${o.adminEmail}\nRelease: ${version}\n`);
  if(v['dry-run']){console.log('Dry run: no files written, processes started or network access.');return;}
  if(o.stripe&&!process.env.STRIPE_API_KEY)console.log('Stripe is included. Until you configure test credentials, checkout uses PP System.')
  await new MantaProjectCreator(o).create();
}

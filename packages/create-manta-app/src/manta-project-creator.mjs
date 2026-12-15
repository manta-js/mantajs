// Manta fork of MedusaProjectCreator.create/initializeProject/setupProject/
// startServices from create-medusa-app v2.23.1 (MIT, Copyright Medusa).
// Changes: fixed Manta composition, pinned bundled template, local/external/
// Docker DB, private onboarding, Manta seed and product-specific app variables.
import {existsSync} from 'node:fs';
import {readFile} from 'node:fs/promises';
import path from 'node:path';
import {openExternalUrl} from './open-browser.mjs';
import {setTimeout as pause} from 'node:timers/promises';
import {checkPackages,checkTemplate,checkGit,scaffold,versionProject,selectedVersions,planProject} from './project.mjs';
import {prepareDatabase} from './medusa/create-db.mjs';
import {collectDatabaseCredentials} from './prompts.mjs';
import {run,projectEnvironment} from './process.mjs';
import {getBackendDirectory} from './medusa/project-paths.mjs';
export class MantaProjectCreator {
  constructor(options){this.options=options;this.dest=path.resolve(options.cwd,options.name);this.environment=projectEnvironment();}
  async create(){await this.initializeProject();await this.setupProject();await this.startServices();}
  async initializeProject(){
    const o=this.options;
    await checkTemplate(o.template,{storefront:o.storefront!==false});await checkPackages(o);o.plan=await planProject(o);checkGit();
    if(o.install){
      await run('npm',['--version'],o.cwd,'npm prerequisite check',{timeout:15000});
      if(!o.packagesDir)for(const [name,version]of Object.entries(selectedVersions(o)))await run('npm',['view',`@mantajs/${name}@${version}`,'version'],o.cwd,`Exact @mantajs/${name}@${version} availability (local MVP: supply --packages-dir)`,{timeout:30000});
      if(!o.skipDb&&o.database==='docker')await run('docker',['compose','version'],o.cwd,'Docker Compose prerequisite check',{timeout:15000});
      if(!o.skipDb&&o.database!=='docker'){
        console.log(o.database==='local'?'Preparing a dedicated Manta database on local PostgreSQL…':'Checking the supplied PostgreSQL database…');
        const database=await prepareDatabase({dbName:o.dbName,dbUrl:o.database==='external'?o.databaseUrl:undefined,host:o.dbHost,port:o.dbPort,user:o.dbUser,password:process.env.PGPASSWORD||'',promptCredentials:o.interactive?collectDatabaseCredentials:undefined});
        o.databaseUrl=database.databaseUrl;o.dbName=database.databaseName;
      }
    }
    await scaffold(o);console.log('Developer documentation: npm run docs:connect -- --client codex|claude|cursor (Manta + Medusa; optional --manta-only). Review the project MCP servers in your client.');versionProject(this.dest);console.log(`Manta project created: ${o.name}`);
  }
  async setupProject(){
    const o=this.options;
    const logDir=path.join(this.dest,'.starter','cli-logs');
    if(!o.install){console.log(`Next: cd ${o.name}\nReview apps/backend/.env and README.md.\nInstall: npm ${existsSync(path.join(this.dest,'package-lock.json'))?'ci':'install'}\n${o.database==='docker'?'Start PostgreSQL + Redis: docker compose up -d --wait\n':'Prepare a dedicated PostgreSQL database before setup.\n'}Initialize Manta: npm run setup\nStart: npm run dev`);return;}
    console.log(`Installing Manta Core, Dashboard${(o.composition??'all')==='all'?', Quotation, Sales Proposals, Company Credit, Bank Transfer, Lists, Sales Representative and Documents':''}${o.storefront===false?'':' and storefront'}…`);
    await run('npm',[existsSync(path.join(this.dest,'package-lock.json'))?'ci':'install','--no-audit','--no-fund'],this.dest,'Dependency installation',{env:this.environment,logDir});
    if(o.skipDb){console.log(`Dependencies installed. Next: cd ${o.name}, configure apps/backend/.env, then npm run setup && npm run dev.`);return;}
    if(o.database==='docker'){
      console.log('Starting dedicated PostgreSQL + Redis containers…');
      await run('docker',['compose','up','-d','--wait'],this.dest,'PostgreSQL + Redis startup',{timeout:120000,env:this.environment,logDir});
    }
    console.log('Preparing Manta products, commerce settings and your merchant account…');
    await run('npm',['run','setup'],this.dest,'Database setup',{env:this.environment,logDir});
    console.log(`Manta setup complete.\nMerchant access: apps/backend/.starter/admin-access.json${o.storefront===false?'':'\nYour boutique: http://localhost:8000'}\nYour dashboard: http://localhost:9000/app`);
  }
  async startServices(){
    const o=this.options;
    if(!o.install||o.skipDb)return;
    if(o.noStart){console.log(`Start Manta: cd ${o.name} && npm run dev`);return;}
    console.log(`Starting your Manta ${o.storefront===false?'dashboard':'boutique and dashboard'}. Ctrl+C stops the servers.`);
    const controller=new AbortController();
    const onboarding=o.noBrowser?Promise.resolve():this.openManta(controller.signal).catch(()=>{});
    try{await run('npm',['run','dev'],this.dest,'Manta development servers',{interactive:true,env:this.environment,logDir:path.join(this.dest,'.starter','cli-logs')});}
    finally{controller.abort();await onboarding;}
  }
  async getMerchantAccessUrl(){
    const directory=path.join(getBackendDirectory(this.dest),'.starter');
    let access;
    try{access=JSON.parse(await readFile(path.join(directory,'admin-access.json'),'utf8'));}
    catch(error){
      if(error.code!=='ENOENT')throw error;
      access={version:1,kind:'invite',url:(await readFile(path.join(directory,'admin-invitation.txt'),'utf8')).trim()};
    }
    if(access?.version!==1||!['invite','login'].includes(access.kind)||typeof access.url!=='string')throw new Error('Unexpected merchant access');
    const url=new URL(access.url);
    if(url.origin!=='http://localhost:9000'||url.pathname!==`/app/${access.kind}`||url.username||url.password)throw new Error('Unexpected merchant access');
    return url;
  }
  async openManta(signal){
    // Like upstream, wait for the real application before opening onboarding.
    const deadline=Date.now()+180000;
    while(!signal.aborted&&Date.now()<deadline){
      await pause(750,undefined,{signal});
      try{
        const health=await fetch('http://localhost:9000/health',{signal:AbortSignal.any([signal,AbortSignal.timeout(2000)])});
        const storefront=health.ok&&this.options.storefront!==false?await fetch('http://localhost:8000',{signal:AbortSignal.any([signal,AbortSignal.timeout(3000)])}):null;
        if(!health.ok||(this.options.storefront!==false&&!storefront?.ok))continue;
        const url=await this.getMerchantAccessUrl();
        await openExternalUrl(url.href,{signal});if(this.options.storefront!==false)await openExternalUrl('http://localhost:8000',{signal});
        console.log('Manta is ready. Follow the merchant access and the first B2B steps in README.md.');return;
      }catch(error){if(signal.aborted)return;}
    }
    if(!signal.aborted)console.log(`Open the ${this.options.storefront===false?'dashboard':'boutique and dashboard'} URL${this.options.storefront===false?'':'s'} above when startup finishes. Merchant access remains in its private file.`);
  }
}

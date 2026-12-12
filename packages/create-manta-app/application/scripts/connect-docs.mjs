import {execFileSync} from 'node:child_process';
import {lstat,readFile,mkdir,mkdtemp,writeFile,rename,rm,chmod,realpath} from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {fileURLToPath} from 'node:url';
import {parseArgs} from 'node:util';
import {createInterface} from 'node:readline/promises';
export const documentationServers=Object.freeze([
 {name:'manta',url:'https://docs.mantajs.com/mcp'},
 {name:'medusa',url:'https://docs.medusajs.com/mcp'},
]);
const object=value=>value!==null&&typeof value==='object'&&!Array.isArray(value);
const canonicalUrl=value=>{try{const url=new URL(value);return url.href.replace(/\/$/,'');}catch{return null;}};
async function readOptional(file){try{return await readFile(file,'utf8');}catch(error){if(error.code==='ENOENT')return null;throw error;}}
async function jsonConfig(file){const text=await readOptional(file);if(text===null)return{};let value;try{value=JSON.parse(text);}catch{throw new Error(`Invalid JSON configuration: ${path.basename(file)}. No changes written.`);}if(!object(value)||('mcpServers'in value&&!object(value.mcpServers)))throw new Error('Expected an object with an optional mcpServers object. No changes written.');return value;}
async function safeDirectory(project,relative){let current=project;for(const part of relative.split('/').filter(Boolean)){current=path.join(current,part);try{const stat=await lstat(current);if(!stat.isDirectory()||stat.isSymbolicLink())throw new Error('Client configuration directory must be a regular project directory.');}catch(error){if(error.code!=='ENOENT')throw error;await mkdir(current);}}return current;}
async function regularTarget(file){try{const stat=await lstat(file);if(!stat.isFile()||stat.isSymbolicLink())throw new Error('Client configuration must be a regular project file.');}catch(error){if(error.code!=='ENOENT')throw error;}}
// Resolve existing ancestors too: a missing target may still live below a home alias.
async function canonicalPath(file){try{return await realpath(file);}catch(error){if(error.code!=='ENOENT')throw error;const parent=path.dirname(file);if(parent===file)throw error;return path.join(await canonicalPath(parent),path.basename(file));}}
async function assertProjectScope(project,userDirectory,client){
 const home=await canonicalPath(path.resolve(userDirectory)),codexHome=await canonicalPath(path.resolve(process.env.CODEX_HOME??path.join(home,'.codex')));
 if(project===home)throw new Error('Refusing the home directory as a project; global configuration must remain unchanged.');
 if(project===codexHome)throw new Error('Refusing CODEX_HOME as a project; global configuration must remain unchanged.');
 const target=path.join(project,client==='codex'?'.codex/config.toml':client==='cursor'?'.cursor/mcp.json':'.mcp.json');
 const globalFile=client==='codex'?path.join(codexHome,'config.toml'):path.join(home,client==='cursor'?'.cursor/mcp.json':'.claude.json');
 if(await canonicalPath(target)===await canonicalPath(globalFile))throw new Error('Refusing a project target that resolves to global configuration.');
}
function planServers(local,inherited,servers,{higherPriority={},detectDisabled=false}={}){
 const entries=Object.entries({...inherited,...local,...higherPriority}),urls=new Set(entries.map(([,entry])=>object(entry)?canonicalUrl(entry.url):null));
 const names=new Set([...Object.keys(local),...Object.keys(inherited),...Object.keys(higherPriority)]),added=[],existing=[],existingDisabled=[];
 for(const server of servers){if(urls.has(canonicalUrl(server.url))){existing.push(server);const matches=entries.filter(([,entry])=>object(entry)&&canonicalUrl(entry.url)===canonicalUrl(server.url));if(detectDisabled&&matches.every(([,entry])=>entry.enabled===false||entry.disabled===true))existingDisabled.push(server);continue;}let name=server.name;for(let i=2;names.has(name);i++)name=`${server.name}-${i}`;names.add(name);urls.add(canonicalUrl(server.url));added.push({...server,name});}
 return {added,existing,existingDisabled};
}
function nativeCodex(args,{directory,environment}){try{return execFileSync('codex',['mcp',...args],{cwd:directory,env:environment,encoding:'utf8',timeout:15000,maxBuffer:2*1024*1024,stdio:['ignore','pipe','pipe']});}catch{throw new Error('Codex configuration failed. Install Codex separately and check the existing TOML configuration; no trust settings are changed.');}}
async function codexEntries(text,execute){
 if(text===null)return{};
 // Let Codex parse its own full TOML grammar. No user config is rewritten.
 const stagingDirectory=await mkdtemp(path.join(os.tmpdir(),'manta-docs-codex-'));
 try{await writeFile(path.join(stagingDirectory,'config.toml'),text,{mode:0o600});let entries;try{entries=JSON.parse(execute(['list','--json'],{directory:stagingDirectory,environment:{...process.env,CODEX_HOME:stagingDirectory}}));}catch{throw new Error('Codex could not read the existing configuration. No project configuration was changed.');}if(!Array.isArray(entries))throw new Error('Invalid Codex MCP list response.');return Object.fromEntries(entries.map(entry=>[entry.name,{...(entry.transport??entry),...(entry.enabled===undefined?{}:{enabled:entry.enabled}),...(entry.disabled===undefined?{}:{disabled:entry.disabled})}]));}finally{await rm(stagingDirectory,{recursive:true,force:true});}
}
export async function connectDocumentation({project=process.cwd(),client,mantaOnly=false,userDirectory=os.homedir(),executeCodex=nativeCodex}={}){
 if(client==='claude'&&process.env.CLAUDE_CONFIG_DIR)throw new Error('Custom CLAUDE_CONFIG_DIR detected. Use Claude Code project MCP setup directly to preserve its inherited configuration.');
 if(!['codex','claude','cursor'].includes(client))throw new Error('Choose a client: codex, claude or cursor.');
 project=await realpath(project);
 await assertProjectScope(project,userDirectory,client);
 const servers=mantaOnly?documentationServers.slice(0,1):documentationServers;
 if(client==='codex'){
  const directory=await safeDirectory(project,'.codex'),file=path.join(directory,'config.toml');await regularTarget(file);
  const before=await readOptional(file),globalFile=path.join(process.env.CODEX_HOME??path.join(userDirectory,'.codex'),'config.toml');
  const local=await codexEntries(before,executeCodex),inherited=globalFile===file?{}:await codexEntries(await readOptional(globalFile),executeCodex),plan=planServers(local,inherited,servers,{detectDisabled:true});
  // Native TOML edits are staged so a failed second add cannot leave a partial pair.
  if(plan.added.length){
   const stagingDirectory=await mkdtemp(path.join(directory,'.manta-mcp-'));
   try{
    if(before!==null)await writeFile(path.join(stagingDirectory,'config.toml'),before,{mode:0o600});
    for(const server of plan.added)executeCodex(['add',server.name,'--url',server.url],{directory:stagingDirectory,environment:{...process.env,CODEX_HOME:stagingDirectory}});
    if(await readOptional(file)!==before)throw new Error('Client configuration changed during setup; retry.');
    await chmod(path.join(stagingDirectory,'config.toml'),0o600);
    await rename(path.join(stagingDirectory,'config.toml'),file);
   }finally{await rm(stagingDirectory,{recursive:true,force:true});}
  }
  return {client,file,...plan,trust:'Trust the project in Codex normally; untrusted project configuration stays inactive.'};
 }
 const relative=client==='claude'?'.mcp.json':'.cursor/mcp.json',directory=await safeDirectory(project,path.dirname(relative)==='.'?'':path.dirname(relative)),file=path.join(project,relative);await regularTarget(file);
 const before=await readOptional(file),config=await jsonConfig(file);
 const globalFile=client==='claude'?path.join(userDirectory,'.claude.json'):path.join(userDirectory,'.cursor/mcp.json');
 const inheritedConfig=globalFile===file?{}:await jsonConfig(globalFile);
 // Claude local scope overrides project scope, which overrides user scope.
 const higherPriority=client==='claude'?inheritedConfig.projects?.[project]?.mcpServers??{}:{};
 const plan=planServers(config.mcpServers??{},inheritedConfig.mcpServers??{},servers,{higherPriority});
 if(plan.added.length){
  const merged={...config,mcpServers:{...config.mcpServers}};
  for(const server of plan.added)Object.defineProperty(merged.mcpServers,server.name,{value:client==='claude'?{type:'http',url:server.url}:{url:server.url},enumerable:true});
  // Refuse concurrent changes instead of overwriting another configuration edit.
  if(await readOptional(file)!==before)throw new Error('Client configuration changed during setup; retry.');
  const temporary=path.join(directory,`.manta-mcp-${process.pid}-${Date.now()}.tmp`);
  try{await writeFile(temporary,JSON.stringify(merged,null,2)+'\n',{mode:0o600,flag:'wx'});await rename(temporary,file);}finally{await rm(temporary,{force:true});}
 }
 return {client,file,...plan,trust:client==='claude'?'Approve these project MCP servers in Claude Code; approvals are not changed.':'Review and enable the project servers in Cursor; tool approvals are not changed.'};
}
export async function connectDocumentationCli(args=process.argv.slice(2)){
 const {values}=parseArgs({args,strict:true,options:{client:{type:'string'},'manta-only':{type:'boolean'},help:{type:'boolean'}}});
 if(values.help){console.log('Connect project documentation: --client codex|claude|cursor [--manta-only]. Default: Manta + Medusa. No client installation or global configuration changes.');return;}
 let client=values.client;if(!client&&process.stdin.isTTY){const prompt=createInterface({input:process.stdin,output:process.stdout});try{client=(await prompt.question('Documentation client: codex / claude / cursor: ')).trim();}finally{prompt.close();}}
 const result=await connectDocumentation({client,mantaOnly:Boolean(values['manta-only'])});
 console.log(`Project ${client} configuration: ${path.relative(process.cwd(),result.file)}`);
 for(const server of result.added)console.log(`Added ${server.name}: ${server.url}`);
 for(const server of result.existing)console.log(client!=='codex'?`Configured by URL: ${server.url}; approval state is managed by the client (existing settings retained)`:result.existingDisabled.some(item=>item.url===server.url)?`Already configured but disabled: ${server.url}. Enable explicitly in your client if wanted; the preference was retained.`:`Already configured by URL: ${server.url} (existing settings retained)`);
 console.log(result.trust);console.log('In the client, verify the selected documentation servers and ask a task using native Medusa APIs plus Manta Company permissions. Configuration alone is not a connection receipt.');
}
if(process.argv[1]&&await realpath(path.resolve(process.argv[1])).catch(()=>null)===await realpath(fileURLToPath(import.meta.url)))connectDocumentationCli().catch(error=>{console.error(error.message);process.exitCode=1;});

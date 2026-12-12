import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,readFile,writeFile,symlink,readdir} from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {connectDocumentation} from '../application/scripts/connect-docs.mjs';
async function fixture(){const directory=await mkdtemp(path.join(os.tmpdir(),'manta-docs-test-'));const project=path.join(directory,'project'),userDirectory=path.join(directory,'user');await mkdir(project);await mkdir(userDirectory);return{project,userDirectory};}
for(const client of ['claude','cursor'])test(`${client}: empty project creates the native pair and is idempotent`,async()=>{
 const fixtureOptions=await fixture();const first=await connectDocumentation({...fixtureOptions,client});assert.equal(first.added.length,2);
 const source=await readFile(first.file,'utf8'),config=JSON.parse(source);assert.deepEqual(Object.keys(config.mcpServers),['manta','medusa']);
 if(client==='claude')assert.equal(config.mcpServers.medusa.type,'http');else assert.equal(config.mcpServers.medusa.type,undefined);
 const replay=await connectDocumentation({...fixtureOptions,client});assert.equal(replay.added.length,0);assert.equal(replay.existing.length,2);assert.equal(await readFile(first.file,'utf8'),source);
 assert.deepEqual(await readdir(fixtureOptions.userDirectory),[]);
});
for(const client of ['claude','cursor'])test(`${client}: preserve collision, disabled alias and global URL without copying secrets`,async()=>{
 const options=await fixture();const file=path.join(options.project,client==='claude'?'.mcp.json':'.cursor/mcp.json');await mkdir(path.dirname(file),{recursive:true});
 const existing={custom:true,mcpServers:{manta:{command:'existing-command',env:{PRIVATE:'keep'}},disabledAlias:{url:'https://docs.medusajs.com/mcp/',disabled:true}}};await writeFile(file,JSON.stringify(existing));
 const result=await connectDocumentation({...options,client});assert.equal(result.added[0].name,'manta-2');const config=JSON.parse(await readFile(file));assert.deepEqual(config.mcpServers.manta,existing.mcpServers.manta);assert.deepEqual(config.mcpServers.disabledAlias,existing.mcpServers.disabledAlias);assert.equal(config.custom,true);assert.deepEqual(result.existingDisabled,[]);
 const globalFile=path.join(options.userDirectory,client==='claude'?'.claude.json':'.cursor/mcp.json');await mkdir(path.dirname(globalFile),{recursive:true});const global=JSON.stringify({mcpServers:{otherName:{url:'https://docs.mantajs.com/mcp',headers:{Authorization:'private'}}}});await writeFile(globalFile,global);
 await writeFile(file,'{}');const dedup=await connectDocumentation({...options,client});assert.equal(dedup.added.length,1);assert.equal(dedup.added[0].name,'medusa');assert.equal(await readFile(globalFile,'utf8'),global);assert.doesNotMatch(await readFile(file,'utf8'),/private|Authorization/);
});
test('Manta only does not remove existing Medusa or alter its settings',async()=>{const options=await fixture();const initial=await connectDocumentation({...options,client:'claude'});const before=await readFile(initial.file,'utf8');const result=await connectDocumentation({...options,client:'claude',mantaOnly:true});assert.equal(result.added.length,0);assert.equal(await readFile(initial.file,'utf8'),before);});
test('invalid existing JSON and symlink targets are refused without overwrite',async()=>{const options=await fixture(),file=path.join(options.project,'.mcp.json');await writeFile(file,'invalid');await assert.rejects(connectDocumentation({...options,client:'claude'}),/Invalid JSON/);assert.equal(await readFile(file,'utf8'),'invalid');const other=await fixture();await symlink(file,path.join(other.project,'.mcp.json'));await assert.rejects(connectDocumentation({...other,client:'claude'}),/regular project file/);});
test('unknown client fails before any file is created',async()=>{const options=await fixture();await assert.rejects(connectDocumentation({...options,client:'other'}),/Choose a client/);assert.deepEqual(await readdir(options.project),[]);});
test('Manta-only fresh configuration adds no Medusa entry',async()=>{const options=await fixture();const result=await connectDocumentation({...options,client:'cursor',mantaOnly:true});assert.deepEqual(Object.keys(JSON.parse(await readFile(result.file)).mcpServers),['manta']);});
test('failed native Codex edit leaves the existing project file unchanged',async()=>{
 const options=await fixture(),directory=path.join(options.project,'.codex'),file=path.join(directory,'config.toml');await mkdir(directory);const before='# existing config\n';await writeFile(file,before);
 await assert.rejects(connectDocumentation({...options,client:'codex',executeCodex(args){if(args[0]==='list')return '[]';throw new Error('Client unavailable');}}),/Client unavailable/);
 assert.equal(await readFile(file,'utf8'),before);assert.deepEqual(await readdir(directory),['config.toml']);
});
test('disabled inherited Codex URL stays disabled and is reported explicitly',async()=>{
 const options=await fixture(),globalDirectory=path.join(options.userDirectory,'.codex');await mkdir(globalDirectory);const globalFile=path.join(globalDirectory,'config.toml'),before='[mcp_servers.globalMedusa]\nurl = "https://docs.medusajs.com/mcp"\nenabled = false\n';await writeFile(globalFile,before);
 const {writeFileSync}=await import('node:fs');
 const result=await connectDocumentation({...options,client:'codex',executeCodex(args,context){if(args[0]==='list')return JSON.stringify([{name:'globalMedusa',enabled:false,transport:{type:'streamable_http',url:'https://docs.medusajs.com/mcp'}}]);writeFileSync(path.join(context.environment.CODEX_HOME,'config.toml'),'[mcp_servers.manta]\nurl = "https://docs.mantajs.com/mcp"\n');return '';}});
 assert.equal(result.added.length,1);assert.equal(result.added[0].name,'manta');assert.deepEqual(result.existingDisabled.map(server=>server.name),['medusa']);assert.equal(await readFile(globalFile,'utf8'),before);
});
test('project name precedence does not count a shadowed global URL as connected',async()=>{
 const options=await fixture();await writeFile(path.join(options.userDirectory,'.claude.json'),JSON.stringify({mcpServers:{medusa:{type:'http',url:'https://docs.medusajs.com/mcp'}}}));await writeFile(path.join(options.project,'.mcp.json'),JSON.stringify({mcpServers:{medusa:{type:'http',url:'https://example.test/other'}}}));
 const result=await connectDocumentation({...options,client:'claude'});assert.equal(result.added.find(server=>server.url==='https://docs.medusajs.com/mcp').name,'medusa-2');
});
test('Manta-only CLI output refers to selected servers and never claims a connected pair',async()=>{
 const options=await fixture(),{execFileSync}=await import('node:child_process');const output=execFileSync(process.execPath,[new URL('../application/scripts/connect-docs.mjs',import.meta.url).pathname,'--client','cursor','--manta-only'],{cwd:options.project,env:{...process.env,HOME:options.userDirectory},encoding:'utf8'});
 assert.match(output,/selected documentation servers/);assert.doesNotMatch(output,/verify both|Added medusa|pair connected/);
});

for(const client of ['claude','cursor','codex'])for(const alias of [false,true])test(`${client}: refuse home project${alias?' alias':''} before changing global configuration`,async()=>{
 const options=await fixture();let project=options.userDirectory;if(alias){project=path.join(options.project,'home-alias');await symlink(options.userDirectory,project);}
 const globalFile=path.join(options.userDirectory,client==='codex'?'.codex/config.toml':client==='cursor'?'.cursor/mcp.json':'.claude.json');await mkdir(path.dirname(globalFile),{recursive:true});const before=client==='codex'?'# private user settings\n':'{"privateUserSetting":true}';await writeFile(globalFile,before);
 await assert.rejects(connectDocumentation({...options,project,client,executeCodex(){throw new Error('Native client must not run for a global target');}}),/project.*global|home directory/i);
 assert.equal(await readFile(globalFile,'utf8'),before);
});
test('Codex refuses a canonical global target and CODEX_HOME project even through aliases',async()=>{
 const options=await fixture(),configDirectory=path.join(options.project,'.codex');await mkdir(configDirectory);const globalFile=path.join(configDirectory,'config.toml'),before='# retain global\n';await writeFile(globalFile,before);const alias=path.join(options.userDirectory,'codex-alias');await symlink(configDirectory,alias);const prior=process.env.CODEX_HOME;
 try{process.env.CODEX_HOME=alias;for(const project of [options.project,alias])await assert.rejects(connectDocumentation({...options,project,client:'codex',executeCodex(){throw new Error('Native client must not run for a global target');}}),/project.*global|CODEX_HOME/i);assert.equal(await readFile(globalFile,'utf8'),before);}finally{if(prior===undefined)delete process.env.CODEX_HOME;else process.env.CODEX_HOME=prior;}
});
test('Claude local scope shadows the project URL and all approval preferences are retained',async()=>{
 const options=await fixture(),globalFile=path.join(options.userDirectory,'.claude.json');const before=JSON.stringify({mcpServers:{legacy:{type:'http',url:'https://example.test/user'}},projects:{[options.project]:{mcpServers:{medusa:{type:'http',url:'https://example.test/local'}},disabledMcpjsonServers:['medusa'],enabledMcpjsonServers:['legacy'],enableAllProjectMcpServers:false}}});await writeFile(globalFile,before);
 const projectFile=path.join(options.project,'.mcp.json');await writeFile(projectFile,JSON.stringify({mcpServers:{medusa:{type:'http',url:'https://docs.medusajs.com/mcp'}}}));
 const result=await connectDocumentation({...options,client:'claude'});assert.equal(result.added.find(server=>server.url==='https://docs.medusajs.com/mcp')?.name,'medusa-2');assert.equal(await readFile(globalFile,'utf8'),before);assert.equal(JSON.parse(await readFile(projectFile)).mcpServers.medusa.url,'https://docs.medusajs.com/mcp');
});
test('CLI invoked through a symlink runs setup instead of silently succeeding',async()=>{
 const options=await fixture(),{execFileSync}=await import('node:child_process');const entry=path.join(options.project,'connect-docs-alias.mjs');await symlink(new URL('../application/scripts/connect-docs.mjs',import.meta.url).pathname,entry);
 const output=execFileSync(process.execPath,[entry,'--client','cursor','--manta-only'],{cwd:options.project,env:{...process.env,HOME:options.userDirectory},encoding:'utf8'});assert.match(output,/Added manta/);assert.equal(JSON.parse(await readFile(path.join(options.project,'.cursor/mcp.json'))).mcpServers.manta.url,'https://docs.mantajs.com/mcp');
});

test('Codex parser staging is private and is removed after a native parse failure',async()=>{
 const options=await fixture();await mkdir(path.join(options.userDirectory,'.codex'));await writeFile(path.join(options.userDirectory,'.codex/config.toml'),'private_setting = "synthetic"\n');const {stat}=await import('node:fs/promises');const {statSync}=await import('node:fs');let staged;
 await assert.rejects(connectDocumentation({...options,client:'codex',executeCodex(args,{directory}){staged=directory;assert.equal(statSync(directory).mode&0o777,0o700);assert.equal(statSync(path.join(directory,'config.toml')).mode&0o777,0o600);throw new Error('synthetic parser failure');}}),/Codex could not read/);
 assert(staged);await assert.rejects(stat(staged),{code:'ENOENT'});
});
test('JSON client CLI does not infer approval or activation from configuration alone',async()=>{
 const options=await fixture(),{execFileSync}=await import('node:child_process');await connectDocumentation({...options,client:'cursor'});const output=execFileSync(process.execPath,[new URL('../application/scripts/connect-docs.mjs',import.meta.url).pathname,'--client','cursor'],{cwd:options.project,env:{...process.env,HOME:options.userDirectory},encoding:'utf8'});assert.match(output,/Configured by URL: .*approval state is managed by the client/);assert.doesNotMatch(output,/Already configured but disabled|pair connected/);
});

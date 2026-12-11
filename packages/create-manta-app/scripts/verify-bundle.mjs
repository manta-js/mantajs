import { readFile, readdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkTemplate } from '../src/project.mjs';
const starter=process.argv[2]||'manta';
if(!['manta','forge'].includes(starter))throw new Error('Unknown bundled starter');
const templateName=starter==='forge'?'application-forge':'application';
const provenanceFile=starter==='forge'?'starter-forge-source.json':'starter-source.json';
const root=fileURLToPath(new URL('../',import.meta.url));
await checkTemplate(path.join(root,'templates',templateName));
let source;
try {source=JSON.parse(await readFile(path.join(root,provenanceFile),'utf8'));}
catch {throw new Error('Bundle a clean starter candidate before packing.');}
if(!/^[a-f0-9]{40}$/.test(source.commit) || !Object.keys(source.files||{}).length)throw new Error('Missing starter provenance.');
for(const [file,expected] of Object.entries(source.files)) {
  const target=path.resolve(root,'templates',templateName,file);
  // Vendor files are relative to the template, including ../vendor in provenance.
  const actual=file.startsWith('../vendor/')?path.join(root,'vendor',path.basename(file)):target;
  if(!file.startsWith('../vendor/') && !target.startsWith(path.join(root,'templates',templateName)+path.sep))throw new Error('Invalid provenance path.');
  const hash=createHash('sha256').update(await readFile(actual)).digest('hex');
  if(hash!==expected)throw new Error(`Bundled file changed: ${file}`);
}
const actualFiles=[];
async function inventory(dir,prefix=''){
  let entries;
  try {entries=await readdir(dir,{withFileTypes:true});}catch(e){if(e.code==='ENOENT')return;throw e;}
  for(const entry of entries){
    const relative=path.posix.join(prefix,entry.name);
    if(entry.isDirectory())await inventory(path.join(dir,entry.name),relative);
    else if(entry.isFile())actualFiles.push(relative);
    else throw new Error('Unsupported file in bundle.');
  }
}
await inventory(path.join(root,'templates',templateName));
await inventory(path.join(root,'vendor'),'../vendor');
if(JSON.stringify(actualFiles.sort())!==JSON.stringify(Object.keys(source.files).sort()))throw new Error('Bundle contains unrecorded or missing files. Rebuild the starter snapshot.');
console.log(`Verified bundled Manta snapshot ${source.commit}.`);

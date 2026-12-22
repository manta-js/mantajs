import {createHash} from 'node:crypto';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import path from 'node:path';
import {coreBackendManifest,selectedVersions,lockName} from '../src/project.mjs';

// Stand-in bytes for installation tests. Never modify the source application locks.
export async function installationFixture(template,packagesDir,composition='core') {
  await mkdir(packagesDir,{recursive:true});
  await mkdir(path.join(template,'locks'),{recursive:true});
  const backend=coreBackendManifest(JSON.parse(await readFile(path.join(template,'apps/backend/package.json'),'utf8')),{composition});
  const packages={'apps/backend':backend};
  for(const [name,version] of Object.entries(selectedVersions({composition}))) {
    const file=`mantajs-${name}-${version}.tgz`,bytes=Buffer.from('fixture');
    await writeFile(path.join(packagesDir,file),bytes);
    backend.dependencies['@mantajs/'+name]='file:../../vendor/'+file;
    packages['node_modules/@mantajs/'+name]={
      version,resolved:'file:vendor/'+file,integrity:'sha512-'+createHash('sha512').update(bytes).digest('base64')
    };
  }
  for(const starter of ['manta','forge'])for(const storefront of [true,false]){
    const workspaces=storefront?['apps/backend','apps/storefront']:['apps/backend'];
    const entries={'':{name:'original',workspaces},...packages};
    entries['node_modules/'+backend.name]={resolved:'apps/backend',link:true};
    if(storefront){
      entries['apps/storefront']={name:'starter-'+starter};
      entries['node_modules/starter-'+starter]={resolved:'apps/storefront',link:true};
    }
    const lock={manta:{compositionSchema:2},name:'original',lockfileVersion:3,packages:entries};
    await writeFile(path.join(template,'locks',lockName({starter,storefront,composition})),JSON.stringify(lock));
  }
  return packagesDir;
}

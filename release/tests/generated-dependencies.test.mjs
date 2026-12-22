import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const app=new URL('../../packages/create-manta-app/application/',import.meta.url);
const read=file=>JSON.parse(readFileSync(new URL(file,app)));
for(const name of ['manta','forge','manta-backend','forge-backend','manta-sales-desk','forge-sales-desk','manta-sales-desk-backend','forge-sales-desk-backend']){
 test(name+' locks the corrected RushStack semver in the application',()=>{
  const lock=read('locks/'+name+'.json');
  const pin=read('package.json').overrides['@rushstack/node-core-library'].semver;
  assert.equal(pin,'7.8.6');
  const owner='node_modules/@rushstack/node-core-library';
  assert.ok(lock.packages[owner].dependencies.semver);
  const dep=lock.packages[owner+'/node_modules/semver']??lock.packages['node_modules/semver'];
  assert.equal(dep.version,pin);
  assert.equal(dep.resolved,'https://registry.npmjs.org/semver/-/semver-'+pin+'.tgz');
  assert.match(dep.integrity,/^sha512-/);
 });
}

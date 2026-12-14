import {test} from 'node:test';
import assert from 'node:assert/strict';
import reconcileScript, {reconcileAdminAccess, validateRequest} from '../application/apps/backend/src/scripts/reconcile-admin-access.ts';
import {mkdtempSync,mkdirSync,writeFileSync,readFileSync,statSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';

const request = {version:1,requestId:'a'.repeat(64),email:'admin@example.test',backendOrigin:'http://localhost:9000',previousUrl:null};
const nativeInvite = {id:'invite_1',email:request.email,token:'native.token.new',accepted:false};
function nativeFixture({users=[],invites=[],validationError}={}) {
  const calls = [];
  const user = {
    listUsers:async()=>users, listInvites:async()=>invites,
    validateInviteToken:async token=>{calls.push(['validate',token]);if(validationError && token!=='native.token.new')throw validationError;return {...nativeInvite,token};},
    refreshInviteTokens:async ids=>{calls.push(['refresh',ids]);return [nativeInvite];},
  };
  const create = async email=>{calls.push(['create',email]);return nativeInvite;};
  return {user,create,calls};
}
test('existing native Admin returns login without touching invitations',async()=>{
  const f=nativeFixture({users:[{id:'user_1'}],invites:[nativeInvite]});
  const result=await reconcileAdminAccess(f.user,f.create,{...request,previousUrl:'http://localhost:9000/app/invite?token=stale'});
  assert.equal(result.kind,'login');assert.equal(result.url,'http://localhost:9000/app/login');assert.deepEqual(f.calls,[]);
});
test('fresh account creates and verifies a native invitation',async()=>{
  const f=nativeFixture();const result=await reconcileAdminAccess(f.user,f.create,request);
  assert.equal(result.kind,'invite');assert.equal(result.url,'http://localhost:9000/app/invite?token=native.token.new');
  assert.deepEqual(f.calls,[['create',request.email],['validate','native.token.new']]);
});
test('existing valid native token is preserved without refresh',async()=>{
  const f=nativeFixture({invites:[nativeInvite]});const url='http://localhost:9000/app/invite?token=existing.token.value';
  const result=await reconcileAdminAccess(f.user,f.create,{...request,previousUrl:url});
  assert.equal(result.url,url);assert.deepEqual(f.calls,[['validate','existing.token.value']]);
});
for(const name of ['TokenExpiredError','JsonWebTokenError'])test(`native ${name} triggers one controlled refresh and verifies result`,async()=>{
  const error=new Error('native verification refusal');error.name=name;
  const f=nativeFixture({invites:[nativeInvite],validationError:error});
  const result=await reconcileAdminAccess(f.user,f.create,{...request,previousUrl:'http://localhost:9000/app/invite?token=old.token.value'});
  assert.equal(result.url,'http://localhost:9000/app/invite?token=native.token.new');
  assert.deepEqual(f.calls,[['validate','old.token.value'],['refresh',['invite_1']],['validate','native.token.new']]);
});
for(const previousUrl of [null,'','malformed','http://evil.test/app/invite?token=old'])test(`missing or invalid previous URL refreshes the unique existing invite ${previousUrl}`,async()=>{
  const f=nativeFixture({invites:[nativeInvite]});await reconcileAdminAccess(f.user,f.create,{...request,previousUrl});
  assert.deepEqual(f.calls,[['refresh',['invite_1']],['validate','native.token.new']]);
});
test('unexpected verification failure propagates without mutating native invitation',async()=>{
  const cause=new Error('database connection unavailable');const f=nativeFixture({invites:[nativeInvite],validationError:cause});
  await assert.rejects(reconcileAdminAccess(f.user,f.create,{...request,previousUrl:'http://localhost:9000/app/invite?token=old'}),e=>e===cause);
  assert.deepEqual(f.calls,[['validate','old']]);
});
test('accepted invite without account is refused rather than recreated',async()=>{
  const f=nativeFixture({invites:[{...nativeInvite,accepted:true}]});
  await assert.rejects(reconcileAdminAccess(f.user,f.create,request),/Accepted invitation/);assert.deepEqual(f.calls,[]);
});
test('native rotation refusal triggers refresh',async()=>{
  const cause=Object.assign(new Error('rotated'),{type:'invalid_data'});const f=nativeFixture({invites:[nativeInvite],validationError:cause});
  await reconcileAdminAccess(f.user,f.create,{...request,previousUrl:'http://localhost:9000/app/invite?token=old'});
  assert.equal(f.calls.filter(c=>c[0]==='refresh').length,1);
});
test('invalid request origin and project identity are refused',()=>{
  for(const input of [{...request,email:'invalid'},{...request,backendOrigin:'https://user:secret@example.test'},{...request,backendOrigin:'https://example.test/path'}])assert.throws(()=>validateRequest(input));
});
test('native script entrypoint scopes the private request, uses native invite workflow and writes a private result',async t=>{
  const root=mkdtempSync(path.join(tmpdir(),'manta-native-reconcile-'));const cwd=process.cwd();const environment={...process.env};
  t.after(()=>{process.chdir(cwd);for(const key of Object.keys(process.env))if(!(key in environment))delete process.env[key];Object.assign(process.env,environment);rmSync(root,{recursive:true,force:true});});
  const backend=path.join(root,'apps/backend');const directory=path.join(backend,'.starter');mkdirSync(directory,{recursive:true});
  writeFileSync(path.join(root,'manta.project.json'),JSON.stringify({mode:'b2b',adminEmail:request.email}));
  const input=path.join(directory,'admin-access-request.json');writeFileSync(input,JSON.stringify(request),{mode:0o600});
  process.chdir(backend);process.env.STARTER_DEMO_SEED='1';process.env.NODE_ENV='test';process.env.MANTA_ADMIN_ACCESS_INPUT=input;
  const f=nativeFixture();const workflowCalls=[];
  const container={resolve(key){if(key==='user')return f.user;if(key==='rbac')return {listRbacRoles:async()=>[{id:'role_super_admin'}]};if(key==='workflows')return {run:async(...args)=>{workflowCalls.push(args);return {result:[nativeInvite]};}};throw new Error('Unexpected service');}};
  await reconcileScript({container});
  assert.equal(workflowCalls[0][0],'create-invite-step');assert.deepEqual(workflowCalls[0][1].input.invites,[{email:request.email,roles:[{role_id:'role_super_admin'}]}]);
  const file=path.join(directory,'admin-access.json');const result=JSON.parse(readFileSync(file,'utf8'));
  assert.equal(result.kind,'invite');assert.equal(result.requestId,request.requestId);assert.equal(statSync(file).mode&0o777,0o600);
  writeFileSync(path.join(root,'manta.project.json'),JSON.stringify({mode:'b2b',adminEmail:'other@example.test'}));
  await assert.rejects(reconcileScript({container}),/does not match this project/);
});

// Fork of Medusa create-medusa-app v2.23.1 src/utils/create-db.ts,
// postgres-client.ts and format-connection-string.ts (MIT, Copyright Medusa).
// Changes: direct pg client, injectable prompts/client, bounded connections,
// explicit errors, no raw credential output, close every client on failure.
import {isIP} from 'node:net';
async function postgresClient(options, Client) {
  const Constructor=Client||(await import('pg')).default.Client;
  const client=new Constructor({...options,connectionTimeoutMillis:5000,query_timeout:10000});
  try {await client.connect();return client;} catch(error) {await client.end().catch(()=>{});throw error;}
}
export function formatConnectionString({user,password,host,port,db}) {
  const url=new URL(`postgresql://localhost/${encodeURIComponent(db)}`);
  const ipv6=isIP(host)===6?host:(host.startsWith('[')&&host.endsWith(']')?host.slice(1,-1):null);
  if(ipv6&&isIP(ipv6)!==6)throw new Error('Invalid PostgreSQL IPv6 host.');
  if(!ipv6&&!/^[A-Za-z0-9._-]+$/.test(host))throw new Error('PostgreSQL host must be a hostname, IPv4 or IPv6 address.');
  url.hostname=ipv6?`[${ipv6}]`:host;url.port=String(port);url.username=user;url.password=password||'';
  return url.href;
}
export async function createDb({client,db}) {
  await client.query(`CREATE DATABASE ${client.escapeIdentifier(db)}`);
}
export async function doesDbExist(client,dbName) {
  const result=await client.query('SELECT datname FROM pg_catalog.pg_database WHERE datname = $1;',[dbName]);
  return Boolean(result.rowCount);
}
async function connectToMaintenanceDb(connection,Client) {
  try {return await postgresClient({...connection,database:'postgres'},Client);}
  catch {return postgresClient({...connection,database:connection.user},Client);}
}
export async function getDbClientAndCredentials({dbName,dbUrl,host='127.0.0.1',port=5432,user='postgres',password='',promptCredentials,Client}) {
  if(dbUrl) {
    try {
      const client=await postgresClient({connectionString:dbUrl},Client);
      return {client,dbName:new URL(dbUrl).pathname.slice(1),dbConnectionString:dbUrl,existing:true};
    } catch {throw new Error('Cannot connect to the supplied PostgreSQL database. Check its address and credentials.');}
  }
  let connection={host,port,user,password},client;
  try {client=await connectToMaintenanceDb(connection,Client);}
  catch {
    if(!promptCredentials)throw new Error('Cannot connect to local PostgreSQL. Start PostgreSQL and supply --db-user / PGPASSWORD, use --database external, or choose Docker.');
    connection={...connection,...await promptCredentials()};
    try {client=await connectToMaintenanceDb(connection,Client);}
    catch {throw new Error('Cannot connect to local PostgreSQL with the supplied credentials.');}
  }
  try {
    if(await doesDbExist(client,dbName))throw new Error('The project database already exists. Choose another --db-name or use --database external explicitly.');
    const dbConnectionString=formatConnectionString({...connection,db:dbName});
    return {client,dbName,dbConnectionString,connection,existing:false};
  } catch(error) {await client.end().catch(()=>{});throw error;}
}
export async function runCreateDb({client,dbName,connection,Client}) {
  try {await createDb({client,db:dbName});}
  catch {throw new Error('Cannot create the project PostgreSQL database. Check the user has permission to create a database.');}
  finally {await client.end().catch(()=>{});}
  try {return await postgresClient({...connection,database:dbName},Client);}
  catch {throw new Error('The project database was created but cannot be opened. It was preserved; check connection permissions.');}
}
export async function prepareDatabase(options) {
  const prepared=await getDbClientAndCredentials(options);
  let client=prepared.client;
  try {
    if(!prepared.existing)client=await runCreateDb({...prepared,Client:options.Client});
    return {databaseUrl:prepared.dbConnectionString,databaseName:prepared.dbName,created:!prepared.existing};
  } finally {await client.end().catch(()=>{});}
}

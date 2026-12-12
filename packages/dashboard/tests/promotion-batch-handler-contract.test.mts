import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { createRequire } from "node:module"
import path from "node:path"
import vm from "node:vm"
import test from "node:test"
import { reconcileCreatedRules } from "../src/lib/commerce-space/promotion-rule-commit.ts"
import { callable, record } from "./helpers.mts"

// Exercise each installed native handler plus its real refetchBatchRules helper.
// Only the workflow execution and the remote-query database boundary are fixtures.
// This verifies the actual wire response, not the SDK's incorrect response alias.
const require = createRequire(import.meta.url)
const nativeRoot = path.dirname(require.resolve("@medusajs/medusa/package.json"))
for (const ruleType of ["rules", "buy-rules", "target-rules"]) test(`native ${ruleType} batch response supplies the created rules used by reconciliation`, async () => {
  const file = path.join(nativeRoot,"dist/api/admin/promotions/[id]",ruleType,"batch/route.js")
  const nativeRequire = createRequire(file)
  const utils = record(nativeRequire("@medusajs/framework/utils"))
  const keys = record(utils.ContainerRegistrationKeys)
  const created = [{id:"created_rule",attribute:"sales_channel_id",operator:"in",values:[{value:"channel"}]}]
  const queries: unknown[] = []
  let input: Record<string,unknown> | undefined
  const scope = { resolve: (key: string) => {
    assert.equal(key,keys.REMOTE_QUERY)
    return async (query: unknown) => {queries.push(query);return created}
  } }
  const exports: Record<string,unknown> = {}
  vm.runInNewContext(readFileSync(file,"utf8"),{exports,require:(specifier:string)=>specifier==="@medusajs/core-flows"?{
    batchPromotionRulesWorkflow:(candidate:unknown)=>{
      assert.equal(candidate,scope)
      return {run:async (options:{input:Record<string,unknown>})=>{input=options.input;return {result:{created:[{id:"created_rule"}],updated:[],deleted:[]}}}}
    },
  }:nativeRequire(specifier)},{filename:file})
  callable(exports.POST)
  const handler = exports.POST as (request:unknown,response:unknown)=>Promise<void>
  let response: Record<string,unknown> | undefined,status: number | undefined
  const res = {status:(code:number)=>{status=code;return res},json:(body:unknown)=>{response=record(body)}}
  await handler({scope,params:{id:"promo"},validatedBody:{create:[{attribute:"sales_channel_id",operator:"in",values:["channel"]}]},queryConfig:{fields:["id","attribute","operator","values.value"]}},res)
  assert.equal(status,200);assert.ok(response);assert.ok(input)
  assert.equal(input.id,"promo");assert.equal(input.rule_type,ruleType.replaceAll("-","_"))
  assert.equal(queries.length,1);assert.ok(JSON.stringify(queries[0]).includes("created_rule"))
  assert.deepEqual(response.created,created);assert.deepEqual(response.updated,[])
  assert.deepEqual(response.deleted,{ids:[],object:"promotion-rule",deleted:true})
  assert.deepEqual(reconcileCreatedRules([{attribute:"sales_channel_id",operator:"in",values:["channel"]}],created),[{id:"created_rule",attribute:"sales_channel_id",operator:"in",values:["channel"]}])
})

import test from 'node:test'
import assert from 'node:assert/strict'
import {fileURLToPath} from 'node:url'
import {scanNativeWorkflows} from './scan-native-workflows.mjs'
import {nativeWorkflowIds} from '../packages/core/src/lib/native-workflow-ids.ts'

test('the installed Medusa graph matches the reviewed B2B workflow boundary', () => {
  const result = scanNativeWorkflows(fileURLToPath(new URL('../', import.meta.url)))
  assert.ok(result.packages.length > 2)
  assert.deepEqual(result.ids, [...nativeWorkflowIds].sort())
  // Framework job loader and SDK compatibility shim take dynamic names.
  // A changed implementation must be reviewed before accepting another release.
  assert.deepEqual(result.unresolvedCalls.map(({path,sha256,argument}) => [path,sha256,argument]), [
    ['node_modules/@medusajs/framework/dist/jobs/job-loader.js','c8db7f94c516b3520d34ed14aad9f97faf4646d55941769df1d674f150fc5a33','workflowConfig'],
    ['node_modules/@medusajs/workflows-sdk/dist/utils/composer/create-workflow.js','120f6b351774010544f756d48b3799112a54d02bedcc7517e1c03156687d78ed','nameOrConfig']
  ])
})

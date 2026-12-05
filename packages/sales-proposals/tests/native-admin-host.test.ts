import assert from "node:assert/strict";
import {test} from "node:test";
import {spawnSync} from "node:child_process";
import {existsSync} from "node:fs";
import path from "node:path";

test("the shipped Admin native editor uses its host Dashboard provider",()=>{
  let root=process.cwd();
  while(!existsSync(path.join(root,"scripts/build-commercial-commerce.mjs"))) {
    const parent=path.dirname(root);
    assert.notEqual(parent,root,"Run the package's build contract test inside its repository");
    root=parent;
  }
  const result=spawnSync(process.execPath,["scripts/build-commercial-commerce.mjs","--package","sales-proposals","--check","--check-built"],{cwd:root,encoding:"utf8"});
  assert.equal(result.status,0,result.stderr||result.stdout);
});

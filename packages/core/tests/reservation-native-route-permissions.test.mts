import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { readNativeRoutePermissions } from "../build/generation/native-route-permissions.mts";

function fixture(body: string, run: (root: string) => void) {
  const root = mkdtempSync(path.join(os.tmpdir(), "manta-reservation-route-meta-"));
  const folder = path.join(root, "src/dashboard-app/routes");
  mkdirSync(folder, { recursive: true });
  writeFileSync(path.join(folder, "get-route.map.tsx"), body);
  try { run(root); } finally { rmSync(root, { recursive: true, force: true }); }
}

test("lazy-returned Reservation reads flow to nested metadata without collecting breadcrumb callback handles", () => {
  fixture(`export const routes = [{path:'/reservations',handle:{permissions:'reservation_item:read'},children:[{
    path:':id',lazy:async()=>{const page=await import('../../routes/reservations/detail');return {Component:page.Component,handle:{permissions:['inventory_item:read'],breadcrumb:()=>{return {handle:{permissions:['must_not_be_collected:read']}}}}}},
    children:[{path:'metadata/edit',lazy:()=>import('../../routes/reservations/metadata'),handle:{permissions:'reservation_item:update'}}]
  }]}];`, root => {
    const result = readNativeRoutePermissions(root, ["reservations/detail", "reservations/metadata"]);
    assert.deepEqual(result.get("reservations/detail"), { permissions: ["reservation_item:read", "inventory_item:read"], requireAll: true });
    assert.deepEqual(result.get("reservations/metadata"), { permissions: ["reservation_item:read", "inventory_item:read", "reservation_item:update"], requireAll: true });
  });
});

test("conditional lazy handles require review instead of selecting a weaker branch", () => {
  fixture(`export const routes=[{path:'/reservations',lazy:async()=>{await import('../../routes/reservations/detail');if(flag)return {handle:{permissions:['reservation_item:read']}};return {handle:{permissions:['reservation_item:update']}}}}];`, root => {
    assert.throws(() => readNativeRoutePermissions(root, ["reservations/detail"]), /conditional native lazy route permission/);
  });
});

test("an ANY route handle cannot be flattened into an ALL lazy handle", () => {
  fixture(`export const routes=[{path:'/reservations',handle:{permissions:['a:read','b:read'],requireAll:false},lazy:async()=>{await import('../../routes/reservations/detail');return {handle:{permissions:['reservation_item:read']}}}}];`, root => {
    assert.throws(() => readNativeRoutePermissions(root, ["reservations/detail"]), /composed guard/);
  });
});

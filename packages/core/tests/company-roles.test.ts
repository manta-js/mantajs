import "reflect-metadata";
import test from "node:test";
import assert from "node:assert/strict";
import {companyRole,assertRoleAssignment,assertCompanyAdministrator,assertNotLastAdministrator,assertRolePlacement} from "../src/lib/company-roles";
test("only explicit admin and member roles are accepted", () => {
  for (const role of ["admin", "member"]) assert.equal(companyRole(role), role);
  for (const value of [undefined, null, "employee", "super_admin"]) {
    assert.throws(() => companyRole(value));
    assert.deepEqual(companyCapabilities(value as never), []);
  }
});
test("Member cannot promote Admin or administer roles",()=>{assert.throws(()=>assertRoleAssignment("member","admin"));assert.throws(()=>assertCompanyAdministrator("member"));assertRoleAssignment("admin","member");assertCompanyAdministrator("admin");});
test("one Company Admin must remain after role changes",()=>{assert.throws(()=>assertNotLastAdministrator("admin","member",1));assertNotLastAdministrator("admin","member",2);assertNotLastAdministrator("member","member",0);});
test("Admin checkout never needs the optional Member authorization",async()=>{let calls=0;await assertRolePlacement("admin",async()=>{calls++;return false;});assert.equal(calls,0);});
test("Member requires a real explicit positive authorization; errors propagate",async()=>{await assertRolePlacement("member");await assert.rejects(assertRolePlacement("member",async()=>false),/requires approval/);await assertRolePlacement("member",async()=>true);await assert.rejects(assertRolePlacement("member",async()=>{throw Error("quota unavailable");}),/quota unavailable/);});

import { CORE_CAPABILITIES, companyCapabilities, hasCompanyCapability, assertCompanyCapability } from "../src/lib/company-roles";
test("Admin and Member share purchasing, only Admin manages membership and invitations", async () => {
  for (const role of ["member", "admin"] as const) {
    for (const capability of ["members.read", "carts.prepare", "orders.place"] as const) {
      assert.equal(hasCompanyCapability(role, capability), true);
    }
    await assertRolePlacement(role);
  }
  for (const capability of ["invitations.manage", "members.manage"] as const) {
    assertCompanyCapability("admin", capability);
    assert.throws(() => assertCompanyCapability("member", capability), /Company Admin/);
  }
  assert.throws(() => assertRoleAssignment("member","member"));
  assert.equal(hasCompanyCapability("admin","unknown" as never),false);
  assert.equal(hasCompanyCapability("unknown" as never,"orders.place"),false);
  assert.equal(hasCompanyCapability(undefined as never,"invitations.manage"),false);
  assert.ok(Object.isFrozen(companyCapabilities("member")));
});

test("Core enumerates all grants and keeps Member opt-in",()=>{
 assert.ok(Object.isFrozen(CORE_CAPABILITIES));
 assert.deepEqual(companyCapabilities("admin"), CORE_CAPABILITIES);
 assert.equal(new Set(CORE_CAPABILITIES).size,CORE_CAPABILITIES.length);
 assert.deepEqual([...companyCapabilities("member")].sort(),
   ["addresses.manage","addresses.read","carts.prepare","catalog.read","company.read","members.read","orders.after_sales","orders.place","orders.read"]);
 for(const key of ["orders.bypass_approval","members.manage","invitations.manage"] as const){
   assert.ok(companyCapabilities("admin").includes(key));
   assert.ok(!companyCapabilities("member").includes(key));
 }
 assert.deepEqual(companyCapabilities("constructor" as never),[]);
});

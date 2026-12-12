import "reflect-metadata";
import test from "node:test";
import assert from "node:assert/strict";
import {companyRole,assertRoleAssignment,assertCompanyAdministrator,assertNotLastAdministrator,assertRolePlacement} from "../src/lib/company-roles";
test("legacy and newly migrated members are Admin by default; unknown roles never grant",()=>{assert.equal(companyRole(undefined),"admin");assert.equal(companyRole(null),"admin");assert.equal(companyRole("employee"),"employee");assert.throws(()=>companyRole("super_admin"));});
test("Employee cannot promote Admin or administer roles",()=>{assert.throws(()=>assertRoleAssignment("employee","admin"));assert.throws(()=>assertCompanyAdministrator("employee"));assertRoleAssignment("employee","employee");assertCompanyAdministrator("admin");});
test("one Company Admin must remain after role changes",()=>{assert.throws(()=>assertNotLastAdministrator("admin","employee",1));assertNotLastAdministrator("admin","employee",2);assertNotLastAdministrator("employee","employee",0);});
test("Admin checkout never needs the optional Employee authorization",async()=>{let calls=0;await assertRolePlacement("admin",async()=>{calls++;return false;});assert.equal(calls,0);});
test("Employee requires a real explicit positive authorization; errors propagate",async()=>{await assert.rejects(assertRolePlacement("employee"),/requires approval/);await assert.rejects(assertRolePlacement("employee",async()=>false),/requires approval/);await assertRolePlacement("employee",async()=>true);await assert.rejects(assertRolePlacement("employee",async()=>{throw Error("quota unavailable");}),/quota unavailable/);});

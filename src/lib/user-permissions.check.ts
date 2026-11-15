/**
 * Self-check for the per-user access model (UPR-1). No test runner is configured, so this is a
 * plain assert script compiled with the repo's own TypeScript, run from the repository root:
 *
 *     npx tsc src/lib/user-permissions.check.ts --outDir .check --module commonjs \
 *       --target es2022 --moduleResolution node --esModuleInterop --strict \
 *       && node .check/user-permissions.check.js
 */
import assert from "node:assert/strict";
import {
  accessRows,
  PERMISSION_MODULE_LABELS,
  userPermissionsPath,
  userRestrictionsPath,
  type UserPermissions,
} from "./user-permissions";

const access: UserPermissions = {
  baseRole: "SALES_AGENT",
  role: { id: "r1", name: "Sales Agent", builtIn: true },
  roleGrants: {
    leads: { actions: ["view", "create", "edit", "export"], scope: "OWN" },
    reports: { actions: ["view", "export"], scope: "OWN" },
    documents: { actions: ["view"], scope: "OWN" },
  },
  restrictions: [
    { module: "leads", deny: ["export"] },
    { module: "reports", deny: [], maxScope: "NONE" },
  ],
  effective: {
    leads: { actions: ["view", "create", "edit"], scope: "OWN" },
    documents: { actions: ["view"], scope: "OWN" },
  },
  restrictionsEnforced: false,
};

const rows = accessRows(access);
// Only the modules the role grants or a restriction names, in the matrix order.
assert.deepEqual(
  rows.map((r) => r.module),
  ["leads", "reports", "documents"],
);
const [leads, reports, documents] = rows;
assert.deepEqual(leads.removed, ["export"]);
assert.equal(leads.restricted, true);
assert.equal(leads.label, "Leads");
// A module the restriction removes keeps showing what the role grants, with nothing left.
assert.deepEqual(reports.removed, ["view", "export"]);
assert.deepEqual(reports.effectiveActions, []);
assert.equal(reports.effectiveScope, null);
assert.equal(reports.restricted, true);
// An unrestricted module is unchanged.
assert.deepEqual(documents.removed, []);
assert.equal(documents.restricted, false);
// "removed" never lists an action the role did not hold.
for (const row of rows) {
  for (const action of row.removed) assert.ok(row.roleActions.includes(action));
}
// A restriction on a module the role lacks shows nothing to remove.
const extra = accessRows({
  ...access,
  restrictions: [{ module: "payments", deny: ["view"] }],
  effective: access.roleGrants,
});
const payments = extra.find((r) => r.module === "payments");
assert.ok(payments);
assert.deepEqual(payments.roleActions, []);
assert.deepEqual(payments.removed, []);
assert.equal(payments.restricted, false);

assert.equal(PERMISSION_MODULE_LABELS.length, 13);
assert.equal(userPermissionsPath("u1"), "/users/u1/permissions");
assert.equal(userRestrictionsPath("u1"), "/users/u1/restrictions");

console.log("user-permissions.check: all assertions passed");

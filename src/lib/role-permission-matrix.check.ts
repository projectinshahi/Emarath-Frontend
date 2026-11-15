/**
 * Self-check for the role permission matrix rules. No test runner is configured, so this is a
 * plain assert script compiled with the repo's own TypeScript, run from the repository root:
 *
 *     npx tsc src/lib/role-permission-matrix.check.ts --outDir .check --module commonjs \
 *       --target es2022 --moduleResolution node --esModuleInterop --strict \
 *       && node .check/role-permission-matrix.check.js
 */
import assert from "node:assert/strict";
import {
  actionAllowed,
  cellProblem,
  changedModules,
  draftFrom,
  rolePermissionsPath,
  scopeOptions,
  toGrants,
  toggleAction,
  type RolePermissions,
} from "./role-permission-matrix";

const view: RolePermissions = {
  role: {
    id: "r1",
    name: "Senior Agents",
    builtIn: false,
    baseRole: "SALES_AGENT",
  },
  source: "ROLE_GRANTS",
  editable: true,
  readOnlyReason: null,
  permissionEnforcement: "shadow",
  modules: [
    {
      module: "leads",
      label: "Leads",
      inClientSpec: true,
      offeredActions: ["view", "create", "edit", "delete", "approve", "export"],
      offeredScopes: ["OWN", "TEAM", "ALL"],
      granted: { actions: ["view", "create", "edit", "export"], scope: "OWN" },
      baseDefault: {
        actions: ["view", "create", "edit", "export"],
        scope: "OWN",
      },
      openDecisions: "Own = created by or assigned to: H (Q11)",
    },
    {
      module: "data-import-export",
      label: "Data Import / Export",
      inClientSpec: true,
      offeredActions: ["view", "create", "export"],
      offeredScopes: ["OWN", "TEAM", "ALL"],
      granted: null,
      baseDefault: { actions: ["view", "export"], scope: "TEAM" },
      openDecisions: null,
    },
    {
      module: "payments",
      label: "Payments",
      inClientSpec: true,
      offeredActions: ["view", "create", "edit", "delete", "approve", "export"],
      offeredScopes: ["OWN", "TEAM", "ALL"],
      granted: null,
      baseDefault: null,
      openDecisions: null,
    },
  ],
};
const [leads, imports, payments] = view.modules;

assert.equal(rolePermissionsPath("r1"), "/roles/r1/permissions");

// The cap: only what the base role holds, never more, and no scope wider than its own.
assert.equal(actionAllowed(leads, "export"), true);
assert.equal(actionAllowed(leads, "delete"), false);
assert.equal(actionAllowed(payments, "view"), false);
assert.deepEqual(scopeOptions(leads), ["OWN"]);
assert.deepEqual(scopeOptions(imports), ["OWN", "TEAM"]);
assert.deepEqual(scopeOptions(payments), []);

// A fresh draft equals today, so nothing has changed.
const draft = draftFrom(view);
assert.deepEqual(draft.leads, {
  actions: ["view", "create", "edit", "export"],
  scope: "OWN",
});
assert.deepEqual(draft["data-import-export"].actions, []);
assert.deepEqual(changedModules(view, draft), []);

// Removing an action is a change; actions stay in catalogue order whatever the click order.
const narrowed = toggleAction(draft, "leads", "create");
assert.deepEqual(narrowed.leads.actions, ["view", "edit", "export"]);
assert.deepEqual(changedModules(view, narrowed), ["leads"]);
assert.deepEqual(toggleAction(narrowed, "leads", "create").leads.actions, [
  "view",
  "create",
  "edit",
  "export",
]);

// The rules the backend applies, shown before saving.
assert.equal(cellProblem(leads, narrowed.leads), null);
assert.match(
  cellProblem(leads, { actions: ["edit"], scope: "OWN" }) ?? "",
  /View is required/,
);
assert.match(
  cellProblem(leads, { actions: ["view", "delete"], scope: "OWN" }) ?? "",
  /beyond the base role/,
);
assert.match(
  cellProblem(leads, { actions: ["view"], scope: "ALL" }) ?? "",
  /not available/,
);
assert.equal(
  cellProblem(imports, { actions: ["export"], scope: "TEAM" }),
  null,
  "export-only Import/Export",
);
assert.equal(
  cellProblem(payments, { actions: [], scope: "OWN" }),
  null,
  "an empty module grants nothing",
);

// The save body keeps only modules with at least one action.
const added = toggleAction(narrowed, "data-import-export", "export");
assert.deepEqual(toGrants(view, added), [
  { module: "leads", actions: ["view", "edit", "export"], scope: "OWN" },
  { module: "data-import-export", actions: ["export"], scope: "TEAM" },
]);

console.log("role-permission-matrix.check: all assertions passed");

/**
 * Self-check for editing a member's restrictions. No test runner is configured, so this is a
 * plain assert script compiled with the repo's own TypeScript, run from the repository root:
 *
 *     npx tsc src/lib/user-restriction-draft.check.ts --outDir .check --module commonjs \
 *       --target es2022 --moduleResolution node --esModuleInterop --strict \
 *       && node .check/user-restriction-draft.check.js
 */
import assert from "node:assert/strict";
import {
  capOptions,
  draftChanged,
  draftFrom,
  setCap,
  toggleDeny,
  toRestrictions,
} from "./user-restriction-draft";
import type { UserPermissions } from "./user-permissions";

const access: UserPermissions = {
  baseRole: "SALES_AGENT",
  role: { id: "r1", name: "Sales Agent", builtIn: true },
  roleGrants: {
    leads: { actions: ["view", "create", "edit", "export"], scope: "OWN" },
    reports: { actions: ["view", "export"], scope: "OWN" },
    "system-settings": { actions: ["view", "create"], scope: "ALL" },
  },
  restrictions: [{ module: "leads", deny: ["export"] }],
  effective: {
    leads: { actions: ["view", "create", "edit"], scope: "OWN" },
    reports: { actions: ["view", "export"], scope: "OWN" },
    "system-settings": { actions: ["view", "create"], scope: "ALL" },
  },
  restrictionsEnforced: false,
};

// Caps are strictly narrower than the role's scope, NONE included.
assert.deepEqual(capOptions("OWN"), ["NONE", "ASSIGNED"]);
assert.deepEqual(capOptions("ALL"), ["NONE", "ASSIGNED", "OWN", "TEAM"]);
assert.deepEqual(capOptions(null), ["NONE"]);

// The stored set is the starting draft, and nothing has changed yet.
const draft = draftFrom(access);
assert.deepEqual(draft.leads, { deny: ["export"] });
assert.equal(draftChanged(access, draft), false);

// Denying keeps catalogue order; undoing it returns to the stored set.
const more = toggleDeny(draft, "leads", "create");
assert.deepEqual(more.leads?.deny, ["create", "export"]);
assert.equal(draftChanged(access, more), true);
assert.equal(draftChanged(access, toggleDeny(more, "leads", "create")), false);

// A module with nothing taken away is not sent; a cap alone is a restriction.
const capped = setCap(toggleDeny(more, "leads", "export"), "reports", "NONE");
assert.deepEqual(toRestrictions(access, capped), [
  { module: "leads", deny: ["create"] },
  { module: "reports", deny: [], maxScope: "NONE" },
]);
const cleared = toggleDeny(draft, "leads", "export");
assert.deepEqual(toRestrictions(access, cleared), []);
assert.equal(
  draftChanged(access, cleared),
  true,
  "clearing the stored restriction is a change",
);

// Only actions the role holds can be denied, whatever the draft says.
const stray = toggleDeny(draft, "reports", "delete");
assert.deepEqual(toRestrictions(access, stray), [
  { module: "leads", deny: ["export"] },
]);

console.log("user-restriction-draft.check: all assertions passed");
